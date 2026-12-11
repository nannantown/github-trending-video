import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BASE_OPENING_NARRATION, MUSE_INTRO_NARRATION, MUSE_INVITE_NARRATION, LEGACY_MUSE_INVITE_TEASERS, withoutMuseInviteTeaser } from "./muse-invite.mjs";
import { openingNarration, museIntroNarration, museInviteNarration, defaultDurations, calculateFrameDurations } from "../src/data.ts";
import { clipFrames, mainNarrationFrames, coverFrameForDurations, coverOffsetForDurations, TOP1_COVER_LOCAL_FRAME } from "./video-timing.mjs";

const here = dirname(fileURLToPath(import.meta.url));

test("the daily data CLI supplies both Muse clips and preserves the original opening and all five projects", (t) => {
  const root = mkdtempSync(join(tmpdir(), "muse-opening-data-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["scripts", "data", "output"]) mkdirSync(join(root, dir));
  for (const file of ["generate-data.mjs", "muse-invite.mjs"]) copyFileSync(join(here, file), join(root, "scripts", file));
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const projects = Array.from({ length: 5 }, (_, i) => ({ rank: i + 1, name: `project-${i}`, fullName: `owner/project-${i}`, description: `説明${i}`, detail: `詳細${i}`, narration: `紹介${i}。`, stars: 100, todayStars: 10, language: "JavaScript", url: `https://github.com/owner/project-${i}` }));
  writeFileSync(join(root, "data/enriched-trending.json"), JSON.stringify({ date, projects }));
  const result = spawnSync(process.execPath, [join(root, "scripts/generate-data.mjs")], { encoding: "utf-8", timeout: 10_000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const generated = JSON.parse(readFileSync(join(root, "output/trending-data.json")));
  assert.equal(generated.museIntroNarration, MUSE_INTRO_NARRATION);
  assert.equal(generated.museInviteNarration, MUSE_INVITE_NARRATION);
  assert.equal(generated.openingNarration, BASE_OPENING_NARRATION);
  assert.deepEqual(generated.projects, projects);
});

test("Studio and old data migration use the same copy without embedded last-card promises", () => {
  assert.equal(openingNarration, BASE_OPENING_NARRATION);
  assert.equal(museInviteNarration, MUSE_INVITE_NARRATION);
  assert.equal(museIntroNarration, MUSE_INTRO_NARRATION);
  for (const prefix of [MUSE_INTRO_NARRATION, MUSE_INVITE_NARRATION, ...LEGACY_MUSE_INVITE_TEASERS]) {
    assert.equal(withoutMuseInviteTeaser(prefix + prefix + BASE_OPENING_NARRATION), BASE_OPENING_NARRATION);
  }
  const measured = JSON.parse(readFileSync(new URL("../data/muse-invite-timing.json", import.meta.url)));
  assert.ok(measured.introDurationSeconds > 0);
  assert.equal(defaultDurations["muse-invite"], measured.durationSeconds, "Studio uses actual measured preview audio, not a guessed scene length");
  assert.equal(defaultDurations["muse-intro"], measured.introDurationSeconds);
});

test("the measured explanation moves the TOP1 cover once, including for code-first archives", () => {
  const old = { "muse-invite": 3.93, opening: 4.7, "project-1": 6, "project-2": 3, "project-3": 3, "project-4": 3, "project-5": 3, ending: 2 };
  const current = { ...old, "muse-intro": 2.8 };
  const oldFrames = calculateFrameDurations(old), currentFrames = calculateFrameDurations(current);
  assert.equal(oldFrames.museIntro, 0);
  assert.equal(currentFrames.museIntro, clipFrames("muse-intro", 2.8));
  assert.equal(currentFrames.total - oldFrames.total, currentFrames.museIntro);
  assert.equal(mainNarrationFrames(current) - mainNarrationFrames(old), currentFrames.museIntro);
  assert.equal(coverFrameForDurations(current) - coverFrameForDurations(old), currentFrames.museIntro);
  assert.equal(coverFrameForDurations(current), currentFrames.opening + currentFrames.museIntro + currentFrames.museInvite + TOP1_COVER_LOCAL_FRAME);
  assert.equal(coverOffsetForDurations(old), 13633);
  assert.throws(() => coverFrameForDurations({ ...current, "muse-intro": NaN }), /positive measured muse-intro/);
});

test("the invite clip is at least three seconds, follows measured audio, and moves the topic cover", () => {
  const durations = { "muse-invite": 3.93, opening: 2, "project-1": 5, "project-2": 3, "project-3": 3, "project-4": 3, "project-5": 3, ending: 2 };
  const frames = calculateFrameDurations(durations);
  assert.equal(clipFrames("muse-invite", 0.4), 90);
  assert.equal(frames.museInvite, Math.ceil(3.93 * 30) + 15);
  assert.equal(frames.total - frames.endcard, mainNarrationFrames(durations));
  assert.equal(coverFrameForDurations(durations), frames.museInvite + frames.opening + TOP1_COVER_LOCAL_FRAME);
  assert.equal(coverOffsetForDurations(durations), Math.floor((frames.museInvite + frames.opening + TOP1_COVER_LOCAL_FRAME) * 1000 / 30));
  const { ["muse-invite"]: absent, ...legacy } = durations;
  assert.equal(calculateFrameDurations(legacy).museInvite, 0);
  assert.equal(coverOffsetForDurations(legacy), 7000);
});
