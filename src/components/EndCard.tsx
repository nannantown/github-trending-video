import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";

// Muse invite end card (2026-11-30 owner order). Keep in sync with the caption
// block in scripts/generate-caption.mjs (a test checks both carry the same code).
export const MUSE_INVITE_CODE = "EDIHFA";

const BG = "#0d1117";
const ACCENT = "#3fb950";
const SANS = "'Noto Sans JP', 'Noto Sans CJK JP', 'Hiragino Sans', sans-serif";
const MONO = "'Noto Sans Mono CJK JP', 'SF Mono', Menlo, monospace";

export const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill
      style={{
        background: BG,
        fontFamily: SANS,
        color: "#ffffff",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "0 90px",
        opacity,
      }}
    >
      <div
        style={{
          background: ACCENT,
          color: BG,
          fontSize: 30,
          fontWeight: 800,
          letterSpacing: "0.12em",
          padding: "10px 28px",
          borderRadius: 999,
        }}
      >
        AI TREND DAILY
      </div>

      <div style={{ marginTop: 56, fontSize: 76, fontWeight: 800, lineHeight: 1.25 }}>
        <span style={{ color: ACCENT }}>Muse</span> を使ってみよう
      </div>

      <div
        style={{
          marginTop: 36,
          fontSize: 38,
          fontWeight: 500,
          lineHeight: 1.6,
          color: "rgba(255, 255, 255, 0.85)",
        }}
      >
        僕が毎日使っているAIアシスタント。
        <br />
        調べものから制作まで、まるごと任せられます
      </div>

      <div
        style={{
          marginTop: 80,
          fontSize: 34,
          fontWeight: 700,
          color: "rgba(255, 255, 255, 0.7)",
          letterSpacing: "0.1em",
        }}
      >
        招待コード
      </div>

      <div
        style={{
          marginTop: 20,
          border: `5px solid ${ACCENT}`,
          borderRadius: 28,
          background: "rgba(63, 185, 80, 0.08)",
          padding: "28px 72px",
          fontFamily: MONO,
          fontSize: 128,
          fontWeight: 700,
          letterSpacing: "0.14em",
          lineHeight: 1.1,
        }}
      >
        {MUSE_INVITE_CODE}
      </div>

      <div style={{ marginTop: 56, fontSize: 36, fontWeight: 500, lineHeight: 1.6 }}>
        Museアプリの設定 →「トークンを使う」に
        <br />
        このコードを入力してください
      </div>

      <div
        style={{
          marginTop: 40,
          fontSize: 30,
          lineHeight: 1.6,
          color: "rgba(255, 255, 255, 0.65)",
        }}
      >
        ※新規登録から48時間以内が対象です
        <br />
        ※私にも特典が入る招待コードです
      </div>

      <div
        style={{
          marginTop: 72,
          fontSize: 32,
          fontWeight: 700,
          color: "rgba(255, 255, 255, 0.8)",
        }}
      >
        @ai_trend_daily_
      </div>
    </AbsoluteFill>
  );
};
