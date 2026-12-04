import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_OPENING_NARRATION, MUSE_INVITE_TEASER, withMuseInviteTeaser } from "./muse-invite.mjs";
import { openingNarration } from "../src/data.ts";

const here = dirname(fileURLToPath(import.meta.url));

test("the daily data CLI adds the teaser before the existing opening and preserves all five projects", (t) => {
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
  assert.equal(generated.openingNarration, DEFAULT_OPENING_NARRATION);
  assert.ok(generated.openingNarration.startsWith(MUSE_INVITE_TEASER));
  assert.deepEqual(generated.projects, projects);
});

test("daily/default/Studio opening use one teaser, including data that already carries it", () => {
  assert.equal(openingNarration, DEFAULT_OPENING_NARRATION);
  assert.equal(withMuseInviteTeaser(DEFAULT_OPENING_NARRATION), DEFAULT_OPENING_NARRATION);
  assert.equal(DEFAULT_OPENING_NARRATION.split(MUSE_INVITE_TEASER).length - 1, 1);
});
