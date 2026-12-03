import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
function fixture(t, failing = false) {
  const dir = mkdtempSync(join(tmpdir(), "morioki-narration-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const sub of ["scripts", "data", "output"]) mkdirSync(join(dir, sub));
  for (const file of ["generate-audio.mjs", "tts-reading.mjs"]) copyFileSync(join(here, file), join(dir, "scripts", file));
  writeFileSync(join(dir, "data/tts-readings.json"), JSON.stringify({ Claude: "クロード" }));
  writeFileSync(join(dir, "output/input.json"), JSON.stringify({ openingNarration: "Claudeを確認。", projects: [{ narration: "声を確認。" }], endingNarration: "おしまい。" }));
  // These are deliberately local substitutes. On the old implementation a morioki failure
  // falls through to this successful Edge substitute and incorrectly exits zero.
  writeFileSync(join(dir, "scripts/edge-tts.mjs"), 'export async function synthesizeOnce() { return { audio: Buffer.alloc(6000), words: [] }; }');
  writeFileSync(join(dir, "scripts/aivis-tts.mjs"), `export async function synthesizeOnce(text, options) {
    if (options.speakerName !== "morioki" || options.styleName !== "ノーマル") throw new Error("wrong voice");
    ${failing ? 'throw new Error("registry engine unavailable");' : 'return { audio: Buffer.alloc(6000), words: [{ offset: 0, duration: 1, text }] };'}
  }`);
  for (const name of ["audio-durations.json", "subtitles.json"]) writeFileSync(join(dir, "output", name), "stale success");
  return { dir, run: (env = {}, args = []) => spawnSync(process.execPath, [join(dir, "scripts/generate-audio.mjs"), `--data=${join(dir, "output/input.json")}`, ...args], {
    env: { ...process.env, TTS_VOICE: "morioki", AIVIS_READY: "success", ...env }, encoding: "utf-8", timeout: 10_000,
  }) };
}

test("morioki failure stops generation instead of creating a successful Edge narration", (t) => {
  const { dir, run } = fixture(t, true);
  const result = run();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /TTS attempt 2\/2 failed/);
  assert.doesNotMatch(result.stdout, /Voice: ja-JP-|前の声/);
  assert.equal(existsSync(join(dir, "output/audio-durations.json")), false);
  assert.equal(existsSync(join(dir, "output/subtitles.json")), false);
});

test("failed readiness and legacy voice overrides never authorize other voices", (t) => {
  for (const [env, args] of [[{ AIVIS_READY: "failure" }, []], [{ TTS_VOICE: "edge" }, []], [{}, ["--voice=keita"]]]) {
    const { dir, run } = fixture(t);
    const result = run(env, args);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.equal(existsSync(join(dir, "output/audio-durations.json")), false);
    assert.equal(existsSync(join(dir, "output/subtitles.json")), false);
  }
});

test("successful morioki narration keeps reading substitutions and original subtitle spelling", (t) => {
  const { dir, run } = fixture(t);
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Voice: morioki \(AivisSpeech, speedScale 1.3\)/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "output/audio-durations.json"))), { opening: 1, "project-1": 1, ending: 1 });
  const subtitles = JSON.parse(readFileSync(join(dir, "output/subtitles.json")));
  assert.equal(subtitles.opening.text, "Claudeを確認。");
  assert.equal(subtitles.opening.words[0].text, "Claudeを確認。");
});
