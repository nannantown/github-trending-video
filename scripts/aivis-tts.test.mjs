import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkSpoken, allocateWords, readWav } from "./aivis-tts.mjs";

test("chunkSpoken: script runs are words, punctuation and spaces are pauses, kana runs are cut", () => {
  assert.deepEqual(chunkSpoken("受託ペンテストのぜんこうていを。85 skill、「GPU」"), [
    { text: "受託" },
    { text: "ペンテスト" },
    { text: "のぜんこ" },
    { text: "うていを" },
    { pause: 4 },
    { text: "85" },
    { pause: 1.5 },
    { text: "skill" },
    { pause: 3 },
    { text: "GPU" },
  ]);
});

test("chunkSpoken keeps symbols the voice reads, drops brackets, leaves a sentence-end period out of a word", () => {
  assert.deepEqual(chunkSpoken("精度95%（Node.js.）CI/CD"), [
    { text: "精度" },
    { text: "95" },
    { text: "%" },
    { text: "Node.js" },
    { pause: 4 },
    { text: "CI" },
    { text: "/" },
    { text: "CD" },
  ]);
});

test("allocateWords shares the speech span by mora weight; pauses take time but are not words", () => {
  const words = allocateWords([{ text: "あ" }, { pause: 2 }, { text: "いう" }], [1, 0, 2], 0.5, 1.0);
  assert.deepEqual(words, [
    { offset: 0.5, duration: 0.1, text: "あ" },
    { offset: 0.8, duration: 0.2, text: "いう" },
  ]);
  // a word the engine gives no moras still gets a little time
  assert.equal(allocateWords([{ text: "&" }], [0], 0, 1)[0].duration, 1);
});

function wav(samples, rate = 1000) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(s, i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

test("readWav finds the speech span between leading and trailing silence", () => {
  const s = new Array(1000).fill(0);
  for (let i = 200; i < 700; i++) s[i] = i % 2 ? 8000 : -8000;
  assert.deepEqual(readWav(wav(s)), { seconds: 1, start: 0.2, end: 0.7 });
  assert.throws(() => readWav(wav(new Array(100).fill(0))), /silent/);
  assert.throws(() => readWav(Buffer.from("ID3 not a wav at all")), /WAV/);
});
