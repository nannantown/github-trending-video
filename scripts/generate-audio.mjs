/**
 * Generate TTS narration.
 * Voice: morioki (AivisSpeech Engine, scripts/aivis-tts.mjs; the engine runs in the daily-video job).
 * morioki is required. If the engine cannot produce it within the bounded retries, fail before
 * rendering or publishing; never silently replace the voice.
 * Output: public/audio/*.mp3 + output/audio-durations.json
 *
 * Usage:
 *   node scripts/generate-audio.mjs                         # use hardcoded defaults
 *   node scripts/generate-audio.mjs --data=output/trending-data.json  # from data file
 */

import { synthesizeOnce as aivisSynthesizeOnce } from "./aivis-tts.mjs";
import { forSpeech } from "./tts-reading.mjs";
import { BASE_OPENING_NARRATION, MUSE_INTRO_NARRATION, MUSE_INVITE_NARRATION, withoutMuseInviteTeaser } from "./muse-invite.mjs";
import { FPS, MAX_MAIN_FRAMES, MUSE_INTRO_AUDIO_KEY, MUSE_AUDIO_KEY, mainNarrationFrames } from "./video-timing.mjs";
import { readFileSync, writeFileSync, mkdirSync, statSync, rmSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..");
const audioDir = join(rootDir, "public", "audio");
const outputDir = join(rootDir, "output");

const voiceArg = process.argv.find((a) => a.startsWith("--voice="));
const requestedVoice = voiceArg?.slice("--voice=".length) || process.env.TTS_VOICE || "morioki";
const aivisReady = process.env.AIVIS_READY;

// morioki: speedScale 1.3 is a little faster than Edge "+30%" (2026-11-30 narration: 41.7 s vs ~48 s).
// If narration plus padding would leave less than three seconds for the promised code card,
// it is made once more at
// MORIOKI_FAST. The whole morioki attempt must finish within MORIOKI_BUDGET_MS, otherwise generation fails.
const MORIOKI_SPEED = 1.3;
const MORIOKI_FAST = 1.45;
const MORIOKI_BUDGET_MS = 4 * 60 * 1000;

// Default narrations (fallback when no --data is provided)
const defaultNarrations = [
  { filename: MUSE_INTRO_AUDIO_KEY, text: MUSE_INTRO_NARRATION },
  { filename: MUSE_AUDIO_KEY, text: MUSE_INVITE_NARRATION },
  {
    filename: "opening",
    text: BASE_OPENING_NARRATION,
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
    { filename: MUSE_INTRO_AUDIO_KEY, text: MUSE_INTRO_NARRATION },
    { filename: MUSE_AUDIO_KEY, text: MUSE_INVITE_NARRATION },
    { filename: "opening", text: withoutMuseInviteTeaser(data.openingNarration) },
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

function moriokiVoice(speedScale, deadline) {
  return {
    label: `morioki (AivisSpeech, speedScale ${speedScale})`,
    attempts: 2,
    deadline,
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
      const left = voice.deadline - Date.now();
      if (left <= 0) break;
      if (attempt < voice.attempts) await new Promise((r) => setTimeout(r, Math.min(2000 * attempt, left)));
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

// Reserve the full invite card within 59 s, including all clip padding. Never cut project narration.
async function renderMorioki(narrations) {
  const started = Date.now();
  const deadline = started + MORIOKI_BUDGET_MS;
  let out = await renderAll(narrations, moriokiVoice(MORIOKI_SPEED, deadline));
  if (mainNarrationFrames(out.durations) > MAX_MAIN_FRAMES) {
    console.log(`\nmorioki: narration ${(mainNarrationFrames(out.durations) / FPS).toFixed(1)}s leaves less than 3s for the invite card within 59s — once more at speedScale ${MORIOKI_FAST}`);
    out = await renderAll(narrations, moriokiVoice(MORIOKI_FAST, deadline));
    if (mainNarrationFrames(out.durations) > MAX_MAIN_FRAMES) throw new Error(`narration still ${(mainNarrationFrames(out.durations) / FPS).toFixed(1)}s at speedScale ${MORIOKI_FAST}; cannot keep the full 3s invite card within 59s — nothing will be posted`);
  }
  console.log(`\nmorioki: narration made in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return out;
}

async function main() {
  mkdirSync(audioDir, { recursive: true });
  mkdirSync(outputDir, { recursive: true });

  // An unsuccessful attempt must not leave an earlier success manifest for a later run to use.
  for (const name of ["audio-durations.json", "subtitles.json"]) rmSync(join(outputDir, name), { force: true });
  if (requestedVoice.trim().toLowerCase() !== "morioki") {
    throw new Error(`Voice must be morioki; refusing override ${requestedVoice}`);
  }
  if (aivisReady && aivisReady !== "success") {
    throw new Error(`morioki is required: AivisSpeech Engine not ready (${aivisReady}); nothing will be posted`);
  }
  const narrations = loadNarrations();
  const { durations, subtitles } = await renderMorioki(narrations);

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
