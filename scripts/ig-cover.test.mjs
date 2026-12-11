import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractCoverFrame, igCoverPathFor, instagramCoverForYouTube, instagramThumbOffset, videoCoverEnv, coverStillFrame } from "./ig-cover.mjs";
import { coverFrameForDurations, coverOffsetForDurations, TOP1_COVER_LOCAL_FRAME } from "./video-timing.mjs";
import { calculateFrameDurations } from "../src/data.ts";

const here = dirname(fileURLToPath(import.meta.url));
const noFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 ? false : "ffmpeg is not installed";

/** Red for 7 s, then blue for 2 s — the frame at 7000 ms (Instagram's default) is blue. */
function twoColourVideo(path) {
  execFileSync("ffmpeg", ["-y", "-v", "error",
    "-f", "lavfi", "-i", "color=c=red:s=108x192:r=30:d=7",
    "-f", "lavfi", "-i", "color=c=blue:s=108x192:r=30:d=2",
    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0", "-c:v", "libx264", "-pix_fmt", "yuv420p", path]);
}

function colourOf(image) {
  const [r, g, b] = execFileSync("ffmpeg", ["-v", "error", "-i", image, "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  if (r > 200 && g < 60 && b < 60) return "red";
  if (b > 200 && r < 60 && g < 60) return "blue";
  if (g > 100 && r < 60 && b < 60) return "green";
  return `rgb(${r},${g},${b})`;
}

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "ig-cover-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("Instagram's thumb_offset is unchanged (7000 ms unless INSTAGRAM_THUMB_OFFSET_MS)", () => {
  assert.equal(instagramThumbOffset({}), "7000");
  assert.equal(instagramThumbOffset({ INSTAGRAM_THUMB_OFFSET_MS: "2500" }), "2500");
  const ig = readFileSync(join(here, "upload-instagram.mjs"), "utf8");
  assert.match(ig, /const thumbOffset = instagramThumbOffset\(env\);/, "one rule for both platforms");
});

test("the preview still and actual cover share the measured cue, including an explicit zero override", () => {
  const audioDurations = { "muse-invite": 3.93, opening: 4.16, "project-1": 7.4 };
  assert.equal(coverStillFrame({ env: {}, audioDurations }), coverFrameForDurations(audioDurations));
  for (const offset of ["0", "3000", "8000"]) {
    const options = { env: { INSTAGRAM_THUMB_OFFSET_MS: offset }, audioDurations };
    assert.equal(coverStillFrame(options), Math.round(Number(offset) * 30 / 1000));
    assert.equal(instagramThumbOffset(videoCoverEnv(options)), offset);
  }
});

test("the two affected days now select the completed TOP1 card, never Muse or the dated brand opening", () => {
  for (const audioDurations of [
    { "muse-invite": 3.9, opening: 4.21, "project-1": 7.48, "project-2": 6.83, "project-3": 5.94, "project-4": 5.41, "project-5": 5.88, ending: 5.68 },
    { "muse-invite": 3.93, opening: 4.16, "project-1": 7.4, "project-2": 6.85, "project-3": 6.04, "project-4": 5.39, "project-5": 5.81, ending: 5.7 },
  ]) {
    const frames = calculateFrameDurations(audioDurations);
    const firstCardStart = frames.opening + frames.museIntro + frames.museInvite;
    const frame = coverStillFrame({ env: {}, audioDurations });
    assert.equal(frame - firstCardStart, 120, "ProjectCard's detail and star reveals are complete");
    assert.ok(frame < firstCardStart + frames.projects[0], "the cue remains inside TOP1, before TOP2");
    assert.equal(Number(instagramThumbOffset(videoCoverEnv({ env: {}, audioDurations }))), Math.floor(frame * 1000 / 30));
    assert.ok(frame > frames.opening + frames.museIntro + frames.museInvite, "the cue is after the opening and Muse card");
  }
});

test("a new TOP1 cue requires real scene measurements and enough frames for the completed card", () => {
  const valid = { "muse-invite": 3.93, opening: 4.16, "project-1": 7.4 };
  for (const key of ["muse-invite", "opening", "project-1"]) {
    for (const bad of [undefined, null, NaN, Infinity, 0, -1]) {
      assert.throws(() => coverOffsetForDurations({ ...valid, [key]: bad }), /positive measured/);
    }
  }
  assert.throws(() => coverFrameForDurations({ ...valid, "project-1": 3.5 }), /too short/);
  const boundary = { ...valid, "project-1": 3.500001 };
  const frames = calculateFrameDurations({ ...boundary, "project-2": 1, "project-3": 1, "project-4": 1, "project-5": 1, ending: 1 });
  assert.equal(coverFrameForDurations(boundary), frames.museInvite + frames.opening + frames.projects[0] - 1);
  assert.equal(TOP1_COVER_LOCAL_FRAME, 120);
});

test("millisecond conversion cannot seek past a completed TOP1 that ends on the cover frame", { skip: noFfmpeg }, (t) => {
  const dir = tempDir(t);
  const video = join(dir, "trending-20300102.mp4");
  // 113 frames of intro, 121 of TOP1, then TOP2. TOP1's completed local frame 120
  // is global frame 233 (7766.666... ms); rounding up would seek into green TOP2.
  execFileSync("ffmpeg", ["-y", "-v", "error",
    "-f", "lavfi", "-i", "color=c=red:s=108x192:r=30:d=4",
    "-f", "lavfi", "-i", "color=c=blue:s=108x192:r=30:d=5",
    "-f", "lavfi", "-i", "color=c=green:s=108x192:r=30:d=2",
    "-filter_complex", "[0:v]trim=end_frame=113,setpts=PTS-STARTPTS[r];[1:v]trim=end_frame=121,setpts=PTS-STARTPTS[b];[r][b][2:v]concat=n=3:v=1:a=0",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", video]);
  const audioDurations = { "muse-invite": 0.1, opening: 0.26666, "project-1": 3.500001 };
  assert.equal(coverStillFrame({ env: {}, audioDurations }), 233);
  const rounded = instagramCoverForYouTube({ video, env: { INSTAGRAM_THUMB_OFFSET_MS: "7767" } });
  assert.equal(colourOf(rounded), "green", "rounding up would select TOP2 in the encoded video");
  const cover = instagramCoverForYouTube({ video, env: videoCoverEnv({ env: {}, audioDurations }) });
  assert.equal(colourOf(cover), "blue");
});

test("the YouTube thumbnail is the frame Instagram takes from the shared video", { skip: noFfmpeg }, (t) => {
  const dir = tempDir(t);
  const video = join(dir, "trending-20300102.mp4");
  twoColourVideo(video);
  const path = instagramCoverForYouTube({ video, env: {} });
  assert.equal(path, igCoverPathFor(video));
  assert.equal(path, join(dir, "trending-20300102-ig-cover.jpg"));
  assert.equal(colourOf(path), "blue");
  // an override moves both: the cover Instagram gets and the YouTube thumbnail
  instagramCoverForYouTube({ video, env: { INSTAGRAM_THUMB_OFFSET_MS: "3000" } });
  assert.equal(colourOf(path), "red");
});

test("no frame → null (YouTube keeps its own frame), stale frame removed, never throws", { skip: noFfmpeg }, (t) => {
  const dir = tempDir(t);
  const video = join(dir, "trending-20300102.mp4");
  twoColourVideo(video);
  writeFileSync(igCoverPathFor(video), "yesterday's frame");
  const errors = [];
  assert.equal(instagramCoverForYouTube({ video, env: { INSTAGRAM_THUMB_OFFSET_MS: "60000" }, logError: (m) => errors.push(m) }), null);
  assert.equal(existsSync(igCoverPathFor(video)), false);
  assert.match(errors[0], /YouTube keeps its own frame/);
  assert.equal(instagramCoverForYouTube({ video: join(dir, "missing.mp4"), env: {}, logError: () => {} }), null);
  assert.throws(() => extractCoverFrame({ video, offsetMs: -1, out: join(dir, "x.jpg") }), /invalid cover offset/);
});
