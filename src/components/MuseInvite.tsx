import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { MUSE_INVITE_CODE } from "./EndCard";

// Official Muse landing-page character; source and retrieval recorded in docs/muse-introduction.md.
export const MuseInvite: React.FC = () => (
  <AbsoluteFill style={{
    background: "#0d1117", color: "#ffffff",
    fontFamily: "'Noto Sans JP', 'Noto Sans CJK JP', 'Hiragino Sans', sans-serif",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
    textAlign: "center", padding: "90px", gap: 36,
  }}>
    <Img src={staticFile("images/muse-character.webp")} alt="Museの公式キャラクター" style={{ width: 220, height: 220, borderRadius: 56, objectFit: "cover" }} />
    <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.3 }}>
      <span style={{ color: "#3fb950" }}>Muse</span>は作業を任せるAI
    </div>
    <div style={{ fontSize: 42, lineHeight: 1.6, color: "#c9d1d9" }}>
      調べものや作業を<br />代わりに進めてくれるAI
    </div>
    <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1.4 }}>10億トークンの招待コード</div>
    <div style={{
      width: "100%", borderTop: "2px solid #30363d", borderBottom: "2px solid #30363d",
      padding: "32px 0", color: "#3fb950",
      fontFamily: "'Noto Sans Mono CJK JP', 'SF Mono', Menlo, monospace",
      fontSize: 160, fontWeight: 700, lineHeight: 1.1, letterSpacing: "0.04em",
    }}>{MUSE_INVITE_CODE}</div>
    <div style={{ fontSize: 38, fontWeight: 500, lineHeight: 1.6 }}>
      設定 →「トークンを使う」で入力
    </div>
    <div style={{ fontSize: 32, color: "#c9d1d9", lineHeight: 1.8 }}>
      ※新規登録から48時間以内が対象です<br />※私にも特典が入る招待コードです
    </div>
    <div style={{ fontSize: 42, fontWeight: 700, color: "#ffffff" }}>muse.ai/join</div>
  </AbsoluteFill>
);
