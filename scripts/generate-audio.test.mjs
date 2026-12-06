import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MUSE_INTRO_NARRATION, MUSE_INVITE_NARRATION, LEGACY_MUSE_INVITE_TEASERS } from "./muse-invite.mjs";
import { mainNarrationFrames, MAX_MAIN_FRAMES, ENDCARD_FRAMES, MAX_TOTAL_FRAMES } from "./video-timing.mjs";

const here = dirname(fileURLToPath(import.meta.url));
function fixture(t, failing = false) {
  const dir = mkdtempSync(join(tmpdir(), "morioki-narration-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const sub of ["scripts", "data", "output"]) mkdirSync(join(dir, sub));
  for (const file of ["generate-audio.mjs", "tts-reading.mjs", "muse-invite.mjs", "video-timing.mjs"]) copyFileSync(join(here, file), join(dir, "scripts", file));
  writeFileSync(join(dir, "data/tts-readings.json"), JSON.stringify({ Claude: "クロード", Muse: "ミューズ" }));
  writeFileSync(join(dir, "output/input.json"), JSON.stringify({ openingNarration: "Claudeを確認。", projects: [{ narration: "声を確認。" }], endingNarration: "おしまい。" }));
  // These are deliberately local substitutes. On the old implementation a morioki failure
  // falls through to this successful Edge substitute and incorrectly exits zero.
  writeFileSync(join(dir, "scripts/edge-tts.mjs"), 'export async function synthesizeOnce() { return { audio: Buffer.alloc(6000), words: [] }; }');
  writeFileSync(join(dir, "scripts/aivis-tts.mjs"), `import { appendFileSync } from "node:fs";
  export async function synthesizeOnce(text, options) {
    appendFileSync(${JSON.stringify(join(dir, "calls.jsonl"))}, JSON.stringify({ text, ...options }) + "\\n");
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
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "output/audio-durations.json"))), { "muse-intro": 1, "muse-invite": 1, opening: 1, "project-1": 1, ending: 1 });
  const subtitles = JSON.parse(readFileSync(join(dir, "output/subtitles.json")));
  assert.equal(subtitles["muse-intro"].text, MUSE_INTRO_NARRATION);
  assert.equal(subtitles["muse-invite"].text, MUSE_INVITE_NARRATION);
  assert.equal(subtitles["muse-invite"].words[0].text, MUSE_INVITE_NARRATION);
  assert.equal(subtitles.opening.text, "Claudeを確認。");
  assert.equal(subtitles.opening.words[0].text, "Claudeを確認。");
  const calls = readFileSync(join(dir, "calls.jsonl"), "utf-8").trim().split("\n").map(JSON.parse);
  assert.equal(calls[0].text, MUSE_INTRO_NARRATION.replace("Muse", "ミューズ"));
  assert.equal(calls[1].text, MUSE_INVITE_NARRATION);
  assert.equal(calls[2].text, "クロードを確認。");
});

test("old data loses every embedded last-card teaser and gets one dedicated first clip; body stays unchanged", (t) => {
  const { dir, run } = fixture(t);
  const input = JSON.parse(readFileSync(join(dir, "output/input.json")));
  const originalOpening = input.openingNarration;
  input.openingNarration = `${LEGACY_MUSE_INVITE_TEASERS[0]}${LEGACY_MUSE_INVITE_TEASERS[0]}${input.openingNarration}`;
  writeFileSync(join(dir, "output/input.json"), JSON.stringify(input));
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const subtitles = JSON.parse(readFileSync(join(dir, "output/subtitles.json")));
  assert.equal(subtitles.opening.text, originalOpening);
  assert.equal(subtitles["muse-invite"].text, MUSE_INVITE_NARRATION);
  const calls = readFileSync(join(dir, "calls.jsonl"), "utf-8").trim().split("\n").map(JSON.parse);
  assert.equal(calls.filter((call) => call.text.includes("ミューズ")).length, 1);
  assert.ok(calls.every((call) => !call.text.includes("動画の最後に")));
  assert.equal(subtitles["project-1"].text, input.projects[0].narration);
  assert.equal(subtitles.ending.text, input.endingNarration);
});

function longFixture(t, recover) {
  const f = fixture(t);
  const input = { openingNarration: "冒頭。", projects: Array.from({ length: 5 }, (_, i) => ({ narration: `紹介${i + 1}。` })), endingNarration: "末尾。" };
  writeFileSync(join(f.dir, "output/input.json"), JSON.stringify(input));
  // 54 s of audio + 4.5 s of padding: an old main-only check accepted it
  // while dropping the promised end card. A fast retry can optionally shorten it.
  writeFileSync(join(f.dir, "scripts/aivis-tts.mjs"), `export async function synthesizeOnce(text, options) {
    const seconds = ${recover ? 'options.speedScale === 1.45 ? 5.3 : 54 / 9' : '54 / 9'};
    return { audio: Buffer.alloc(Math.round(6000 * seconds)), words: [{ text, offset: 0, duration: seconds }] };
  }`);
  return f;
}

test("a long day retries morioki faster to keep all three seconds of the promised code within 59 s", (t) => {
  const { dir, run } = longFixture(t, true);
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /once more at speedScale 1.45/);
  const frames = mainNarrationFrames(JSON.parse(readFileSync(join(dir, "output/audio-durations.json"))));
  assert.ok(frames <= MAX_MAIN_FRAMES);
  assert.ok(frames + ENDCARD_FRAMES <= MAX_TOTAL_FRAMES);
});

test("a day still too long at 1.45 fails before a render can use manifests and drop the code", (t) => {
  const { dir, run } = longFixture(t, false);
  const result = run();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /cannot keep the full 3s invite card within 59s/);
  assert.equal(existsSync(join(dir, "output/audio-durations.json")), false);
  assert.equal(existsSync(join(dir, "output/subtitles.json")), false);
});
