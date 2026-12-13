/** Backup scheduling uses the broadcast day's window, independent of the runner timezone.
 * GitHub REST workflow runs: created range + event/branch filters (read 2026-12-03).
 * https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const JST = 9 * 60 * MINUTE;
const iso = (time) => new Date(time).toISOString().replace(".000Z", "Z");

/** The same date formerly computed by `TZ=Asia/Tokyo date -d '<slot> minutes ago'`. */
export function backupWindow(now = new Date(), slotMinutes = 510) {
  const time = new Date(now).getTime();
  if (!Number.isFinite(time)) throw new Error("Invalid backup time");
  const today = iso(time + JST).slice(0, 10);
  const day = iso(time + JST - slotMinutes * MINUTE).slice(0, 10);
  // Preserve the old clock evidence window until deployment (and conservatively afterward).
  const start = Date.parse(`${day}T00:00:00+09:00`) + 450 * MINUTE;
  return { day, today, since: iso(start), until: iso(start + DAY) };
}

/** Never treat the following day's clock run as evidence that this day aired. */
export function countOnTimeRuns(pages, window) {
  return pages.flatMap((page) => page.workflow_runs).filter((run) => {
    const time = Date.parse(run.created_at);
    return run.display_title?.endsWith(" (on time)")
      && time >= Date.parse(window.since) && time < Date.parse(window.until);
  }).length;
}

export function backupDecision(window, onTimeCount) {
  if (onTimeCount > 0) return { skip: true, red: false,
    message: `The posting clock already started ${window.day}'s run on time — this late backup does nothing.` };
  if (window.day !== window.today) return { skip: true, red: true,
    message: `No on-time run for ${window.day}. This backup started on ${window.today} and cannot post the next day's episode early; check the missed day.` };
  return { skip: false, red: false,
    message: "No on-time run since this broadcast day's window opened — this backup posts (the posted guard still skips a day already on record)." };
}

export function checkBackup({ now = new Date(), env = process.env, exec = execFileSync } = {}) {
  if (!env.GITHUB_REPOSITORY) throw new Error("GITHUB_REPOSITORY is required");
  const window = backupWindow(now);
  // Paginate rather than silently missing a clock run in an unusually busy window.
  const pages = JSON.parse(exec("gh", ["api", "-X", "GET",
    `repos/${env.GITHUB_REPOSITORY}/actions/workflows/daily-video.yml/runs`,
    "-f", "event=workflow_dispatch", "-f", "branch=main",
    "-f", `created=${window.since}..${window.until}`, "-F", "per_page=100", "--paginate", "--slurp"],
    { encoding: "utf-8", env }));
  return { window, ...backupDecision(window, countOnTimeRuns(pages, window)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const decision = checkBackup();
    appendFileSync(process.env.GITHUB_OUTPUT, `skip=${decision.skip}\n`);
    console.log(`::${decision.red ? "error" : decision.skip ? "notice" : "warning"}::${decision.message}`);
    if (decision.red) process.exitCode = 1;
  } catch (error) {
    console.error(`::error::Backup gate failed: ${error.message}`);
    process.exitCode = 1;
  }
}
