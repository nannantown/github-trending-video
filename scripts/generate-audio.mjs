/**
 * Generate TTS narration.
 * Voice: morioki (AivisSpeech Engine, scripts/aivis-tts.mjs; the engine runs in the daily-video job).
 * When the engine is unreachable, too slow or fails, the whole narration is made with the previous
 * voice instead (Edge TTS ja-JP-NanamiNeural, scripts/edge-tts.mjs) so the post always goes out —
 * never a mix of the two voices. Repo Variable TTS_VOICE=edge switches morioki off (rollback).
 * Output: public/audio/*.mp3 + output/audio-durations.json
 *
 * Usage:
 *   node scripts/generate-audio.mjs                         # use hardcoded defaults
 *   node scripts/generate-audio.mjs --data=output/trending-data.json  # from data file
 *   node scripts/generate-audio.mjs --voice=keita           # Edge male voice (no morioki)
 */

import { synthesizeOnce } from "./edge-tts.mjs";
import { synthesizeOnce as aivisSynthesizeOnce } from "./aivis-tts.mjs";
import { forSpeech } from "./tts-reading.mjs";
import { readFileSync, writeFileSync, mkdirSync, statSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..");
const audioDir = join(rootDir, "public", "audio");
const outputDir = join(rootDir, "output");

const voiceArg = process.argv.find((a) => a.startsWith("--voice="));
const voiceName =
  voiceArg?.split("=")[1] === "keita"
    ? "ja-JP-KeitaNeural"
    : "ja-JP-NanamiNeural";
// AIVIS_READY: outcome of the workflow's "Wait for AivisSpeech Engine" step ("success" when morioki is
// loaded). Unset (local runs) = just try the engine.
const aivisReady = process.env.AIVIS_READY;
const moriokiOff =
  voiceArg ? voiceArg
  : (process.env.TTS_VOICE || "").trim().toLowerCase() === "edge" ? "TTS_VOICE=edge"
  : aivisReady && aivisReady !== "success" ? `AivisSpeech Engine not ready (wait step: ${aivisReady})`
  : null;

// morioki: speedScale 1.3 is a little faster than Edge "+30%" (2026-11-30 narration: 41.7 s vs ~48 s).
// If the main video would pass 59 s (Instagram rejects Reels over 60 s) it is made once more at
// MORIOKI_FAST. The whole morioki attempt must finish within MORIOKI_BUDGET_MS, else Edge.
const MORIOKI_SPEED = 1.3;
const MORIOKI_FAST = 1.45;
const MORIOKI_BUDGET_MS = 4 * 60 * 1000;
// Same arithmetic as calculateFrameDurations in src/data.ts (keep in sync): 0.5 s after each clip, 1 s more after the ending.
const FPS = 30;
const MAX_MAIN_FRAMES = 59 * FPS;
const mainFrames = (d) =>
  Object.entries(d).reduce((n, [k, s]) => n + Math.ceil(s * FPS) + (k === "ending" ? 30 : 15), 0);

// Default narrations (fallback when no --data is provided)
const defaultNarrations = [
  {
    filename: "opening",
    text: "今日のGitHub Trending。注目リポジトリトップ5を紹介します。",
  },
  {
    filename: "project-1",
    text: "第1位、オープンスクリーン。スクリーンスタジオの無料オープンソース代替です。プロ品質の録画と編集がすべて無料で使えます。今日だけで2496スター獲得。",
  },
  {
    filename: "project-2",
    text: "第2位、オーマイコーデックス。OpenAIコーデックスCLIの拡張レイヤーです。カスタムプロンプトやプラグインでCLI開発体験を大幅に向上。今日2852スター獲得で急上昇中。",
  },
  {
    filename: "project-3",
    text: "第3位、システムプロンプトリークス。主要AIモデルのシステムプロンプト集です。ChatGPTやClaudeの裏側が丸見えになる、3万6千スター超えの人気リポジトリ。",
  },
  {
    filename: "project-4",
    text: "第4位、シャーロック。SNSアカウント探索ツールです。ユーザー名ひとつで400以上のサービスを一括検索。7万7千スター突破の定番OSINTツール。",
  },
  {
    filename: "project-5",
    text: "第5位、クロードコード。Anthropic製のAIコーディングエージェントです。ターミナルから自律的にコード生成、編集、Git操作までこなす次世代ツール。今日920スター獲得。",
  },
  {
    filename: "ending",
    text: "以上、今日のGitHub Trendingでした。フォローといいねで、毎朝のトレンドをチェックしましょう。",
  },
];

function loadNarrations() {
  const dataArg = process.argv.find((a) => a.startsWith("--data="));
  if (!dataArg) return defaultNarrations;

  const dataPath = dataArg.split("=")[1];
  const data = JSON.parse(readFileSync(dataPath, "utf-8"));

  const narrations = [
    { filename: "opening", text: data.openingNarration },
  ];
  data.projects.forEach((p, i) => {
    narrations.push({ filename: `project-${i + 1}`, text: p.narration });
  });
  narrations.push({ filename: "ending", text: data.endingNarration });

  return narrations;
}

function getAudioDuration(filePath) {
  // MP3 at 48kbps mono = ~6000 bytes/sec (Edge TTS default codec)
  const size = statSync(filePath).size;
  return Math.round((size / 6000) * 100) / 100;
}

// Each attempt gets TTS_TIMEOUT_MS; after TTS_ATTEMPTS failures the script
// exits 1 saying how long it waited and how often it tried (it must never
// exit 0 without writing audio-durations.json, as it did on 2026-10-13).
const TTS_TIMEOUT_MS = 30_000;
const TTS_ATTEMPTS = 4;

const edgeVoice = {
  label: voiceName,
  attempts: TTS_ATTEMPTS,
  once: (spoken) => synthesizeOnce(spoken, { voice: voiceName, rate: "+30%", timeoutMs: TTS_TIMEOUT_MS }),
};

function moriokiVoice(speedScale, deadline) {
  return {
    label: `morioki (AivisSpeech, speedScale ${speedScale})`,
    attempts: 2,
    once: (spoken) => {
      const left = deadline - Date.now();
      if (left <= 0) return Promise.reject(new Error(`morioki took longer than ${MORIOKI_BUDGET_MS / 1000}s`));
      return aivisSynthesizeOnce(spoken, { speakerName: "morioki", styleName: "ノーマル", speedScale, timeoutMs: 60_000, deadline });
    },
  };
}

async function synthesize(text, outputPath, voice) {
  const errors = [];
  for (let attempt = 1; attempt <= voice.attempts; attempt++) {
    try {
      // the voice gets kana for the words in data/tts-readings.json; the subtitle words keep the original spelling
      const speech = forSpeech(text);
      const { audio, words } = await voice.once(speech.spoken);
      writeFileSync(outputPath, audio);
      return { bytes: audio.length, wordBoundaries: speech.restoreWords(words) };
    } catch (err) {
      errors.push(err.message);
      console.error(`\n  TTS attempt ${attempt}/${voice.attempts} failed: ${err.message}`);
      if (attempt < voice.attempts) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw new Error(
    `TTS が応答しない (${voice.label}): ${voice.attempts} 回試行してすべて失敗 — ${errors.join(" / ")}`,
  );
}

async function renderAll(narrations, voice) {
  console.log(`Voice: ${voice.label}`);
  console.log(`Output: ${audioDir}\n`);
  const durations = {};
  const subtitles = {};
  for (let i = 0; i < narrations.length; i++) {
    const { filename, text } = narrations[i];
    const outputPath = join(audioDir, `${filename}.mp3`);
    process.stdout.write(`[${i + 1}/${narrations.length}] ${filename}... `);
    const result = await synthesize(text, outputPath, voice);
    const duration = getAudioDuration(outputPath);
    durations[filename] = duration;
    subtitles[filename] = { text, words: result.wordBoundaries };
    console.log(`${(result.bytes / 1024).toFixed(0)} KB (${duration}s, ${result.wordBoundaries.length} words)`);
  }
  return { durations, subtitles };
}

// morioki, made once more faster if the main video would pass 59 s. Throws when it cannot be used.
async function renderMorioki(narrations) {
  const started = Date.now();
  const deadline = started + MORIOKI_BUDGET_MS;
  let out = await renderAll(narrations, moriokiVoice(MORIOKI_SPEED, deadline));
  if (mainFrames(out.durations) > MAX_MAIN_FRAMES) {
    console.log(`\nmorioki: main video ${(mainFrames(out.durations) / FPS).toFixed(1)}s > 59s — once more at speedScale ${MORIOKI_FAST}`);
    out = await renderAll(narrations, moriokiVoice(MORIOKI_FAST, deadline));
    if (mainFrames(out.durations) > MAX_MAIN_FRAMES) throw new Error(`main video still ${(mainFrames(out.durations) / FPS).toFixed(1)}s at speedScale ${MORIOKI_FAST}`);
  }
  console.log(`\nmorioki: narration made in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return out;
}

async function main() {
  mkdirSync(audioDir, { recursive: true });
  mkdirSync(outputDir, { recursive: true });

  const narrations = loadNarrations();

  // ::warning:: shows on the run page; the day's post goes out with the previous voice.
  const fellBack = (why) => console.log(`\n::warning::前の声 (Edge ${voiceName}) で出した — morioki が使えなかった: ${why}\n`);
  let out = null;
  if (moriokiOff === null) {
    try {
      out = await renderMorioki(narrations);
    } catch (err) {
      fellBack(err.message);
    }
  } else if (moriokiOff.startsWith("AivisSpeech")) {
    fellBack(moriokiOff);
  } else {
    console.log(`morioki is off (${moriokiOff}) — previous voice`);
  }
  out ??= await renderAll(narrations, edgeVoice);
  const { durations, subtitles } = out;

  // Write durations for Remotion composition
  const durationsPath = join(outputDir, "audio-durations.json");
  writeFileSync(durationsPath, JSON.stringify(durations, null, 2));
  console.log(`\nDurations → ${durationsPath}`);

  // Write subtitle timing data
  const subtitlesPath = join(outputDir, "subtitles.json");
  writeFileSync(subtitlesPath, JSON.stringify(subtitles, null, 2));
  console.log(`Subtitles → ${subtitlesPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
