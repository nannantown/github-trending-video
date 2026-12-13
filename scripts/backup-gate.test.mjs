import test from "node:test";
import assert from "node:assert/strict";
import { backupWindow, backupDecision, countOnTimeRuns, checkBackup } from "./backup-gate.mjs";

test("the Dec 3 03:25 delayed backup belongs to Dec 2 and cannot post Dec 3 early", () => {
  const window = backupWindow(new Date("2026-12-03T03:25:45+09:00"));
  assert.deepEqual(window, { day: "2026-12-02", today: "2026-12-03", since: "2026-12-01T22:30:00Z", until: "2026-12-02T22:30:00Z" });
  assert.deepEqual(backupDecision(window, 1).skip, true);
  assert.deepEqual(backupDecision(window, 0).skip, true);
  assert.deepEqual(backupDecision(window, 0).red, true);
});

test("the broadcast day changes at 08:30 JST, including the year boundary", () => {
  for (const [date, day] of [["2027-01-01T08:29:59+09:00", "2026-12-31"], ["2027-01-01T08:30:00+09:00", "2027-01-01"]]) {
    assert.equal(backupWindow(new Date(date)).day, day);
  }
  const window = backupWindow(new Date("2026-12-03T08:31:00+09:00"));
  assert.equal(backupDecision(window, 0).skip, false);
  assert.equal(backupDecision(window, 1).skip, true);
});

test("a previous day's clock run is found across pages without counting the next day", () => {
  const window = backupWindow(new Date("2026-12-03T03:25:45+09:00"));
  const onTime = (created_at) => ({ display_title: "Daily Trending Video (on time)", created_at });
  assert.equal(countOnTimeRuns([
    { workflow_runs: [onTime(window.until), { display_title: "Daily Trending Video", created_at: window.since }] },
    { workflow_runs: [onTime("2026-12-01T23:00:23Z")] },
  ], window), 1);
  const result = checkBackup({ now: new Date("2026-12-03T03:25:45+09:00"), env: { GITHUB_REPOSITORY: "test/repo" }, exec: (cmd, args) => {
    assert.equal(cmd, "gh");
    assert.ok(args.includes("--paginate"));
    assert.ok(args.includes(`created=${window.since}..${window.until}`));
    return JSON.stringify([{ workflow_runs: [onTime("2026-12-01T23:00:23Z")] }]);
  } });
  assert.equal(result.skip, true);
  assert.equal(result.red, false);
});

test("a failed run query stops instead of guessing that a new post is needed", () => {
  assert.throws(() => checkBackup({ env: { GITHUB_REPOSITORY: "test/repo" }, exec: () => { throw new Error("network down"); } }), /network down/);
});

test("new backup recognizes both the old and new clock, and a stale backup cannot post tomorrow early", () => {
  const window = backupWindow(new Date("2026-12-13T09:02:00+09:00"));
  assert.equal(window.day, "2026-12-13");
  for (const at of ["08:00", "08:30"]) {
    assert.equal(countOnTimeRuns([{ workflow_runs: [{ display_title: "Daily (on time)", created_at: `2026-12-13T${at}:00+09:00` }] }], window), 1);
  }
  assert.equal(backupDecision(window, 0).skip, false);
  const stale = backupWindow(new Date("2026-12-14T08:29:00+09:00"));
  assert.equal(stale.day, "2026-12-13");
  assert.equal(countOnTimeRuns([{workflow_runs: [{display_title: "Daily (on time)", created_at: "2026-12-14T08:00:00+09:00"}]}], stale), 0);
  assert.deepEqual([backupDecision(stale, 0).skip, backupDecision(stale, 0).red], [true, true]);
  assert.throws(() => checkBackup({ env: { GITHUB_REPOSITORY: "test/repo" }, exec: () => { throw Error("unavailable"); } }), /unavailable/);
});
