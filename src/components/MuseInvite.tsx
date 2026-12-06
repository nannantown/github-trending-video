import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { MUSE_INVITE_CODE } from "./EndCard";

// Official Muse landing-page character; source and retrieval recorded in docs/muse-introduction.md.
export const MuseIntro: React.FC = () => (
  <AbsoluteFill style={{
    background: "#0d1117", color: "#ffffff",
    fontFamily: "'Noto Sans JP', 'Noto Sans CJK JP', 'Hiragino Sans', sans-serif",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
    textAlign: "center", padding: 90, gap: 40,
  }}>
    <div style={{ color: "#3fb950", fontSize: 34, fontWeight: 700, letterSpacing: "0.08em" }}>AIエージェント</div>
    <Img src={staticFile("images/muse-character.webp")} alt="Museの公式キャラクター" style={{ width: 256, height: 256, borderRadius: 64, objectFit: "cover" }} />
    <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.4 }}>エージェントみたいに<br />使えるAI、知ってる？</div>
    <div style={{ color: "#3fb950", fontSize: 108, fontWeight: 800, lineHeight: 1.1 }}>Muse</div>
    <div style={{ fontSize: 42, lineHeight: 1.6, color: "#c9d1d9" }}>調べものや作業を<br />代わりに進めてくれるAI</div>
  </AbsoluteFill>
);

// The code is readable as soon as the separate explanation finishes; no hidden entrance.
export const MuseInvite: React.FC = () => (
  <AbsoluteFill style={{
    background: "#0d1117", color: "#ffffff",
    fontFamily: "'Noto Sans JP', 'Noto Sans CJK JP', 'Hiragino Sans', sans-serif",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
    textAlign: "center", padding: "90px", gap: 48,
  }}>
    <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.4 }}>
      Museの特典コードは<br />こちら
    </div>
    <div style={{ fontSize: 52, fontWeight: 700, lineHeight: 1.5 }}>10億トークンがもらえます</div>
    <div style={{
      width: "100%", borderTop: "2px solid #30363d", borderBottom: "2px solid #30363d",
      padding: "42px 0", color: "#3fb950",
      fontFamily: "'Noto Sans Mono CJK JP', 'SF Mono', Menlo, monospace",
      fontSize: 200, fontWeight: 700, lineHeight: 1.1, letterSpacing: "0.04em",
    }}>{MUSE_INVITE_CODE}</div>
    <div style={{ fontSize: 34, fontWeight: 500, lineHeight: 1.7 }}>
      Museアプリの設定 →「トークンを使う」<br />このコードを入力してください
    </div>
    <div style={{ fontSize: 30, color: "#8b949e", lineHeight: 1.8 }}>
      ※新規登録から48時間以内が対象です<br />※私にも特典が入る招待コードです
    </div>
  </AbsoluteFill>
);
