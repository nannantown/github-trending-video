import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareEngine, waitForEngine, initializeMorioki } from "./aivis-engine.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "aivis-start-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { AIVIS_STATE_DIR: dir, AIVIS_DATA_DIR: join(dir, "data"), AIVIS_VERSION: "cpu-1.3.0", AIVIS_MORIOKI_UUID: "test-model" };
  mkdirSync(join(dir, "data/Models"), { recursive: true });
  writeFileSync(join(dir, "data/Models/test-model.aivmx"), "cached model");
  writeFileSync(join(dir, "startup.json"), JSON.stringify({ deadline: 300_000 }));
  return { dir, env };
}

test("a registry EOF is retried, and docker run cannot silently pull again", async (t) => {
  const { env } = fixture(t);
  const calls = []; let pulls = 0;
  const fetchFn = async (url) => new Response(url.endsWith("/version") ? JSON.stringify("1.3.0") : url.endsWith("/speakers") ? JSON.stringify([{ name: "morioki", styles: [{ id: 1 }] }]) : "null");
  await prepareEngine({ env, fetchFn, now: () => 0, sleep: async () => {}, exec: (cmd, args, options) => {
    calls.push({ cmd, args });
    assert.ok(options.timeout <= 300_000);
    if (cmd === "docker" && args[0] === "pull" && ++pulls === 1) throw new Error("registry EOF");
  } });
  assert.equal(pulls, 2);
  assert.ok(calls.find(({ args }) => args[0] === "run").args.includes("--pull=never"));
});

test("three failed pulls never start a container or authorize narration", async (t) => {
  const { dir, env } = fixture(t);
  const calls = [];
  await assert.rejects(prepareEngine({ env, now: () => 0, sleep: async () => {}, exec: (cmd, args) => {
    calls.push(args[0]); throw new Error("registry EOF");
  } }), /failed after 3 attempts/);
  assert.deepEqual(calls, ["pull", "pull", "pull"]);
  writeFileSync(join(dir, "result.json"), JSON.stringify({ ok: false, error: "registry EOF" }));
  await assert.rejects(waitForEngine({ env, now: () => 0, fetchFn: () => { throw new Error("must not accept an unrelated listening server"); } }), /preparation failed: registry EOF/);
});

test("startup budget includes retries and refuses further commands after expiry", async (t) => {
  const { env } = fixture(t);
  let time = 0; let calls = 0;
  await assert.rejects(prepareEngine({ env, now: () => time, sleep: async (ms) => { time += ms; }, exec: () => {
    calls++; time = 300_000; throw new Error("download timed out");
  } }), /failed after 1 attempts/);
  assert.equal(calls, 1);
});

test("readiness requires preparation success plus the installed morioki style initialization", async (t) => {
  const { dir, env } = fixture(t);
  writeFileSync(join(dir, "result.json"), JSON.stringify({ ok: true }));
  const calls = [];
  await initializeMorioki({ deadline: 300_000, now: () => 0, fetchFn: async (url, init) => {
    calls.push({ url, method: init.method });
    if (url.endsWith("/version")) return new Response(JSON.stringify("1.3.0"));
    if (url.endsWith("/speakers")) return new Response(JSON.stringify([{ name: "morioki", styles: [{ name: "ノーマル", id: 497929760 }] }]));
    return new Response(null, { status: 204 });
  } });
  assert.equal(calls.at(-1).url, "http://localhost:10101/initialize_speaker?speaker=497929760");
  assert.equal(calls.at(-1).method, "POST");
});

test("a missing voice or failed initialization never reports ready", async (t) => {
  const { dir, env } = fixture(t);
  writeFileSync(join(dir, "result.json"), JSON.stringify({ ok: true }));
  await assert.rejects(initializeMorioki({ deadline: 300_000, now: () => 0, fetchFn: async (url) => new Response(url.endsWith("/version") ? JSON.stringify("1.3.0") : "[]") }), /morioki is not installed/);
});


test("a completed background initialization remains valid when apt/npm delays observation", async (t) => {
  const { dir, env } = fixture(t);
  writeFileSync(join(dir, "result.json"), JSON.stringify({ ok: true }));
  await waitForEngine({ env, now: () => 360_000 });
});

test("unfinished background preparation expires without authorizing narration", async (t) => {
  const { env } = fixture(t);
  await assert.rejects(waitForEngine({ env, now: () => 300_000 }), /exceeded five minutes/);
});
