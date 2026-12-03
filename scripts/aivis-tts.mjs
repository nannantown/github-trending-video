/**
 * AivisSpeech Engine client (voice "morioki") — same contract as scripts/edge-tts.mjs:
 * synthesizeOnce(text, opts) resolves { audio: Buffer (MP3 48 kbps CBR), words: [{ offset, duration, text }] }
 * (seconds) and rejects on any failure.
 *
 * The engine (VOICEVOX-compatible HTTP API) runs in the daily-video job as the official Docker
 * image (see .github/workflows/daily-video.yml), at AIVIS_ENGINE_URL (default http://localhost:10101).
 *
 * Word timings: AivisSpeech returns 0 for every mora length in /audio_query (Style-Bert-VITS2 has no
 * duration model; measured 2026-11-30 on engine 1.1.0-dev), so there are no real word boundaries.
 * Instead the spoken text is cut into script runs (kanji / hiragana / katakana / latin+digits), each
 * run is weighted by its mora count (/audio_query on the run alone, which is cheap: no synthesis),
 * punctuation and spaces add a pause weight, and the measured speech span of the WAV (leading /
 * trailing silence trimmed) is shared out by weight. Punctuation and spaces are not words (as with
 * Edge), so the subtitles show the same text as before.
 *
 * morioki: AivisHub model baaae3c0-7b22-4605-8ba5-80c959b41a48, ACML 1.0 (commercial use OK,
 * credit optional). It is a real person's voice: never present it as that person or as official.
 */

import { execFileSync } from "child_process";

const ENGINE_URL = process.env.AIVIS_ENGINE_URL || "http://localhost:10101";

// Pause weights in moras, measured on morioki at speedScale 1.3 (2026-11-30, ≈ 0.09 s per mora):
// silence after "。" ≈ 0.38 s, at a space between latin / digits and kana ≈ 0.16 s.
const PAUSE = { sentence: 4, comma: 3, space: 1.5 };
// Long kana runs are cut into pieces of this many characters so the subtitle highlight still moves
// (a kanji word replaced by its kana reading merges with the kana around it).
const KANA_PIECE = 4;
const SILENCE = 0.02 * 32768; // |sample| below this (≈ -34 dBFS) counts as silence

const TOKEN =
  /[A-Za-z0-9０-９Ａ-Ｚａ-ｚ](?:[A-Za-z0-9０-９Ａ-Ｚａ-ｚ.'+&\-]*[A-Za-z0-9０-９Ａ-Ｚａ-ｚ+])?|[\p{Script=Han}々〆ヶ]+|[\p{Script=Hiragana}ー]+|[\p{Script=Katakana}ー]+|\s+|./gsu;

/** Spoken text -> [{ text } | { pause }] in order. Brackets and quotes are dropped (Edge dropped them too);
 * other symbols (%, #, ＋, 〜, / …) stay words so the subtitles keep them. */
export function chunkSpoken(text) {
  const out = [];
  for (const t of text.match(TOKEN) ?? []) {
    if (/^\s+$/.test(t)) out.push({ pause: PAUSE.space });
    else if (/^[。．.！？!?]$/.test(t)) out.push({ pause: PAUSE.sentence });
    else if (/^[、，,・：:；;]$/.test(t)) out.push({ pause: PAUSE.comma });
    else if (/^[\p{Script=Hiragana}ー]+$/u.test(t)) for (const piece of t.match(new RegExp(`.{1,${KANA_PIECE}}`, "gsu"))) out.push({ text: piece });
    else if (!/^[「」『』（）()［］\[\]【】〈〉《》"'“”‘’]$/.test(t)) out.push({ text: t });
  }
  return out;
}

/** Share [start, end] seconds out over the chunks by weight (word = its mora count, min 0.5). */
export function allocateWords(chunks, moraCounts, start, end) {
  const weights = chunks.map((c, i) => (c.text ? Math.max(moraCounts[i] ?? 0, 0.5) : c.pause));
  const total = weights.reduce((a, b) => a + b, 0);
  const unit = total > 0 ? Math.max(end - start, 0) / total : 0;
  const words = [];
  let t = start;
  chunks.forEach((c, i) => {
    const d = weights[i] * unit;
    if (c.text) words.push({ offset: round3(t), duration: round3(d), text: c.text });
    t += d;
  });
  return words;
}

/** 16-bit PCM WAV -> { seconds, start, end } (start / end = first / last sample above the silence level). */
export function readWav(wav) {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") throw new Error("engine did not return a WAV");
  let fmt = null;
  for (let p = 12; p + 8 <= wav.length; ) {
    const id = wav.toString("ascii", p, p + 4);
    const size = wav.readUInt32LE(p + 4);
    if (id === "fmt ") fmt = { channels: wav.readUInt16LE(p + 10), rate: wav.readUInt32LE(p + 12), bits: wav.readUInt16LE(p + 22) };
    if (id === "data") {
      if (!fmt || fmt.bits !== 16) throw new Error(`unsupported WAV format ${JSON.stringify(fmt)}`);
      const frame = 2 * fmt.channels;
      const n = Math.floor(Math.min(size, wav.length - p - 8) / frame);
      const loud = (i) => Math.abs(wav.readInt16LE(p + 8 + i * frame)) > SILENCE;
      let a = 0;
      while (a < n && !loud(a)) a++;
      let b = n - 1;
      while (b > a && !loud(b)) b--;
      if (a >= n) throw new Error("engine returned silent audio");
      return { seconds: n / fmt.rate, start: a / fmt.rate, end: (b + 1) / fmt.rate };
    }
    p += 8 + size + (size % 2);
  }
  throw new Error("WAV has no data chunk");
}

const round3 = (n) => Math.round(n * 1000) / 1000;

// One request, body included, within min(timeoutMs, time left before `deadline`). Resolves the parsed body.
async function call(path, init, { timeoutMs, deadline }, read = "json") {
  const ms = Math.min(timeoutMs, deadline - Date.now());
  if (ms <= 0) throw new Error(`AivisSpeech Engine: out of time before ${path.split("?")[0]}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(`${ENGINE_URL}${path}`, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`AivisSpeech Engine ${path.split("?")[0]} -> HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return read === "json" ? await res.json() : Buffer.from(await res.arrayBuffer());
  } catch (err) {
    if (err.name === "AbortError") throw new Error(`AivisSpeech Engine did not answer within ${ms / 1000}s (${path.split("?")[0]})`);
    if (/fetch failed/.test(err.message)) throw new Error(`AivisSpeech Engine unreachable at ${ENGINE_URL}: ${err.cause?.code ?? err.message}`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

let styleIds = new Map();
async function styleId(speakerName, styleName, limits) {
  const key = `${speakerName}/${styleName}`;
  if (!styleIds.has(key)) {
    const speakers = await call("/speakers", {}, limits);
    const speaker = speakers.find((s) => s.name === speakerName);
    if (!speaker) throw new Error(`speaker "${speakerName}" is not installed in AivisSpeech Engine (installed: ${speakers.map((s) => s.name).join(", ")})`);
    const style = speaker.styles.find((s) => s.name === styleName) ?? speaker.styles[0];
    styleIds.set(key, style.id);
  }
  return styleIds.get(key);
}

const query = (text, id, limits) => call(`/audio_query?text=${encodeURIComponent(text)}&speaker=${id}`, { method: "POST" }, limits);

const moraCount = (q) => (q.accent_phrases ?? []).reduce((n, p) => n + (p.moras?.length ?? 0), 0);

function wavToMp3(wav, deadline) {
  const left = deadline - Date.now();
  if (left <= 0) throw new Error("AivisSpeech Engine: out of time before MP3 encoding");
  try {
    return execFileSync("ffmpeg", ["-v", "error", "-f", "wav", "-i", "pipe:0", "-codec:a", "libmp3lame", "-b:a", "48k", "-f", "mp3", "pipe:1"], {
      input: wav,
      maxBuffer: 64 * 1024 * 1024,
      timeout: Math.min(30_000, left),
      killSignal: "SIGKILL",
    });
  } catch (err) {
    throw new Error(`ffmpeg WAV->MP3 failed: ${err.stderr?.toString() || err.message}`);
  }
}

/** Every request (and its body) ends within timeoutMs, and all of them before `deadline` (epoch ms). */
export async function synthesizeOnce(
  text,
  { speakerName = "morioki", styleName = "ノーマル", speedScale = 1.3, timeoutMs = 60_000, deadline = Date.now() + 5 * 60_000 } = {},
) {
  const limits = { timeoutMs, deadline };
  const id = await styleId(speakerName, styleName, limits);
  const q = await query(text, id, limits);
  q.speedScale = speedScale;
  const wav = await call(`/synthesis?speaker=${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) }, limits, "buffer");
  const { start, end } = readWav(wav);
  const chunks = chunkSpoken(text);
  const moras = [];
  for (const c of chunks) moras.push(c.text ? moraCount(await query(c.text, id, limits)) : 0);
  return { audio: wavToMp3(wav, deadline), words: allocateWords(chunks, moras, start, end) };
}
