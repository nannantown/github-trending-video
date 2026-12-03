/** Pinned AivisSpeech startup with a shared five-minute deadline (including readiness).
 * Docker pull is retried explicitly: docker run must never silently retry a failed pull.
 * https://docs.docker.com/reference/cli/docker/image/pull/ (read 2026-12-03)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BUDGET_MS = 5 * 60_000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const script = fileURLToPath(import.meta.url);
const stateDir = (env) => env.AIVIS_STATE_DIR || join(env.RUNNER_TEMP || tmpdir(), `aivis-${env.GITHUB_RUN_ID || "local"}-${env.GITHUB_RUN_ATTEMPT || "1"}`);
const readJson = (path) => JSON.parse(readFileSync(path, "utf-8"));
const writeJson = (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value));
  renameSync(temporary, path);
};

export async function prepareEngine({ env = process.env, exec = execFileSync, now = Date.now, sleep = pause, fetchFn = fetch } = {}) {
  const state = stateDir(env);
  const { deadline } = readJson(join(state, "startup.json"));
  const run = (cmd, args, maxMs) => {
    const left = deadline - now();
    if (left <= 0) throw new Error("AivisSpeech startup exceeded five minutes");
    return exec(cmd, args, { env, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], timeout: Math.min(maxMs, left), killSignal: "SIGKILL" });
  };
  const image = `ghcr.io/aivis-project/aivisspeech-engine:${env.AIVIS_VERSION}`;
  if (!env.AIVIS_VERSION || !env.AIVIS_MORIOKI_UUID) throw new Error("Pinned AIVIS_VERSION and AIVIS_MORIOKI_UUID are required");
  for (let attempt = 1; ; attempt++) {
    try {
      run("docker", ["pull", "-q", image], 75_000);
      break;
    } catch (error) {
      if (attempt === 3 || deadline - now() <= 0) throw new Error(`AivisSpeech image pull failed after ${attempt} attempts: ${error.stderr?.toString() || error.message}`);
      console.error(`AivisSpeech image pull attempt ${attempt}/3 failed; retrying`);
      await sleep(Math.min(2000 * attempt, deadline - now()));
    }
  }
  const data = env.AIVIS_DATA_DIR || join(env.HOME, "aivis-data");
  const models = join(data, "Models");
  mkdirSync(models, { recursive: true });
  const model = join(models, `${env.AIVIS_MORIOKI_UUID}.aivmx`);
  if (!existsSync(model) || statSync(model).size === 0) {
    try {
      run("curl", ["-fsSL", "--retry", "2", "--max-time", "120", "-o", `${model}.part`, `https://api.aivis-project.com/v1/aivm-models/${env.AIVIS_MORIOKI_UUID}/download?model_type=AIVMX`], 125_000);
      renameSync(`${model}.part`, model);
    } finally { rmSync(`${model}.part`, { force: true }); }
  }
  run("sudo", ["chown", "-R", "1000:1000", data], 15_000);
  run("docker", ["run", "--pull=never", "-d", "--name", "aivis", "--cpus", "4", "-p", "10101:10101", "-v", `${data}:/home/user/.local/share/AivisSpeech-Engine-Dev`, image], 15_000);
  // Readiness runs here in the background too. A slow apt/npm setup must not make
  // a voice that was already ready within budget look late when the waiter observes it.
  await initializeMorioki({ deadline, now, sleep, fetchFn });
}

export async function initializeMorioki({ deadline, fetchFn = fetch, now = Date.now, sleep = pause }) {
  const call = async (path, init = {}, maxMs = 10_000) => {
    const left = deadline - now();
    if (left <= 0) throw new Error("AivisSpeech startup exceeded five minutes");
    const response = await fetchFn(`http://localhost:10101${path}`, { ...init, signal: AbortSignal.timeout(Math.min(maxMs, left)) });
    if (!response.ok) throw new Error(`AivisSpeech ${path}: HTTP ${response.status}`);
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  };
  while (deadline > now()) {
    try { await call("/version", {}, 2000); break; } catch { /* Engine is still loading BERT/models. */ }
    await sleep(Math.min(2000, Math.max(0, deadline - now())));
  }
  const speakers = await call("/speakers");
  const speaker = speakers.find((entry) => entry.name === "morioki");
  const id = speaker?.styles.find((style) => style.name === "ノーマル")?.id ?? speaker?.styles[0]?.id;
  if (!Number.isInteger(id)) throw new Error("morioki is not installed in AivisSpeech Engine");
  await call(`/initialize_speaker?speaker=${id}`, { method: "POST" }, 60_000);
  console.log(`morioki (style ${id}) ready; startup and readiness succeeded`);
}

export async function waitForEngine({ env = process.env, now = Date.now, sleep = pause } = {}) {
  const state = stateDir(env);
  const { deadline } = readJson(join(state, "startup.json"));
  while (true) {
    const result = join(state, "result.json");
    if (existsSync(result)) {
      const status = readJson(result);
      if (!status.ok) throw new Error(`AivisSpeech preparation failed: ${status.error}`);
      // The background worker completed initialization within its own deadline.
      console.log("morioki startup and initialization succeeded; narration may proceed");
      return;
    }
    if (deadline <= now()) throw new Error("AivisSpeech startup exceeded five minutes");
    await sleep(Math.min(2000, deadline - now()));
  }
}

async function main() {
  const mode = process.argv[2];
  const state = stateDir(process.env);
  if (mode === "start") {
    mkdirSync(state, { recursive: true });
    rmSync(join(state, "result.json"), { force: true });
    writeJson(join(state, "startup.json"), { deadline: Date.now() + BUDGET_MS });
    const log = openSync(join(state, "startup.log"), "w");
    const child = spawn(process.execPath, [script, "prepare"], { detached: true, stdio: ["ignore", log, log] });
    child.unref();
    closeSync(log);
    console.log("AivisSpeech startup launched; preparation result must pass before narration");
  } else if (mode === "prepare") {
    try {
      await prepareEngine();
      writeJson(join(state, "result.json"), { ok: true });
    } catch (error) {
      writeJson(join(state, "result.json"), { ok: false, error: error.message });
      throw error;
    }
  } else if (mode === "wait") {
    await waitForEngine();
  } else throw new Error("Usage: node scripts/aivis-engine.mjs start|prepare|wait");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(`::error::${error.message}`); process.exitCode = 1; });
}
