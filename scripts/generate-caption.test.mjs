import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { generateInstagramCaption, generateYouTubeCaption, MUSE_INVITE_BLOCK, MUSE_INVITE_CODE, withMuseInvite } from "./generate-caption.mjs";
import { calculateFrameDurations, endcardFrames, MAX_TOTAL_FRAMES } from "../src/data.ts";

// Inputs and expected output captured on 2026-09-14 by running origin/main's
// (a6e9ffe) scripts/generate-caption.mjs on the day's real data.
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/captions-2026-09-14/${name}`, import.meta.url), "utf-8"));
const data = fixture("trending-data.json");
const hints = fixture("optimization-hints.json");
const legacy = fixture("expected-origin-main.json");
// 2026-11-30: the only change since the capture is the Muse invite block at the very end.
const invite = (s) => `${s}\n\n${MUSE_INVITE_BLOCK}`;
const expected = {
  instagram: invite(legacy.instagram),
  youtube: { ...legacy.youtube, description: invite(legacy.youtube.description) },
};
const dateStr = { full: "2026/09/14", compact: "20260914" };

test("Instagram caption = origin/main capture + Muse invite block at the end (nothing else changes)", () => {
  assert.equal(generateInstagramCaption(data, dateStr, hints), expected.instagram);
});

test("YouTube control arm (standard) reproduces origin/main's title, description and tags exactly", () => {
  const yt = generateYouTubeCaption(data, dateStr, hints, "standard");
  assert.equal(yt.title, expected.youtube.title);
  assert.equal(yt.description, expected.youtube.description);
  assert.deepEqual(yt.tags, expected.youtube.tags);
  assert.equal(yt.categoryId, expected.youtube.categoryId);
  assert.equal(yt.titleTemplate, "standard");
  assert.equal(yt.fallback, undefined);
});

test("YouTube experiment arm (top1) is individualized and carries the legacy metadata as fallback", () => {
  const yt = generateYouTubeCaption(data, dateStr, hints, "top1");
  assert.equal(yt.titleTemplate, "top1");
  assert.equal(yt.title, "colibri — 余ったSSDでフロンティアMoEを回す｜GitHub Trending TOP5 9/14");
  assert.notEqual(yt.description, expected.youtube.description);
  assert.deepEqual(yt.tags, expected.youtube.tags, "tags are shared by both arms");
  assert.deepEqual(yt.fallback, {
    title: expected.youtube.title,
    description: expected.youtube.description,
    titleTemplate: "standard",
  });
});

test("Muse invite: caption and end card carry the same code; an over-limit caption is left as is", () => {
  const endCard = readFileSync(new URL("../src/components/EndCard.tsx", import.meta.url), "utf-8");
  assert.match(endCard, new RegExp(`MUSE_INVITE_CODE = "${MUSE_INVITE_CODE}"`));
  assert.ok(MUSE_INVITE_BLOCK.includes(`コード: ${MUSE_INVITE_CODE}`));
  assert.equal(withMuseInvite("x", () => false), "x");
});

test("End card: the code promised by the opening always gets its full 3 seconds", () => {
  assert.equal(endcardFrames(1500), 90);
  assert.equal(endcardFrames(MAX_TOTAL_FRAMES - 60), 90);
  assert.equal(endcardFrames(MAX_TOTAL_FRAMES - 44), 90);
  const d = { "muse-invite": 2.5, opening: 5, "project-1": 7.8, "project-2": 7.8, "project-3": 7.8, "project-4": 7.8, "project-5": 7.8, ending: 5 };
  const f = calculateFrameDurations(d);
  assert.equal(f.ending, 5 * 30 + 30);
  assert.equal(f.total, f.museInvite + f.opening + f.projects.reduce((a, b) => a + b, 0) + f.ending + f.endcard);
  assert.equal(f.endcard, 90);
  assert.equal(f.total, MAX_TOTAL_FRAMES, "56 s of main + the full 3 s invite card at the boundary");
});
