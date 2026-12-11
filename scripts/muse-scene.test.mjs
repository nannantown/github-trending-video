import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as data from "../src/data.ts";

const nativeRequire = createRequire(import.meta.url);
function component(path, imports) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, require: (name) => Object.hasOwn(imports, name) ? imports[name] : nativeRequire(name) });
  return module.exports;
}

test("both opening variants precede one Muse card with sequential audio and all five projects", () => {
  const Sequence = () => null;
  const Series = Object.assign(() => null, { Sequence: () => null });
  const Muse = () => null, Brand = () => null, Top1 = () => null;
  const { TrendingVideo } = component("../src/compositions/TrendingVideo.tsx", {
    remotion: { AbsoluteFill: "main", Audio: "audio", Series, Sequence, staticFile: (path) => path },
    "../components/Opening": { Opening: Brand }, "../components/OpeningTop1": { OpeningTop1: Top1 },
    "../components/MuseInvite": { MuseInvite: Muse }, "../components/ProjectCard": { ProjectCard: () => null },
    "../components/Ending": { Ending: () => null }, "../components/EndCard": { EndCard: () => null },
    "../components/Subtitle": { Subtitle: () => null }, "../data": data,
  });
  const audioDurations = { "muse-intro": 2.8, "muse-invite": 3.93, opening: 3, "project-1": 3, "project-2": 3, "project-3": 3, "project-4": 3, "project-5": 3, ending: 3 };
  for (const openingVariant of ["brand", "top1"]) {
    for (const [hasIntro, hasInvite] of [[true, true], [false, true], [true, false], [false, false]]) {
      const durations = { ...audioDurations };
      if (!hasIntro) delete durations["muse-intro"];
      if (!hasInvite) delete durations["muse-invite"];
      const frames = data.calculateFrameDurations(durations);
      const element = TrendingVideo({ projects: data.defaultProjects, audioDurations: durations, openingVariant });
      const series = element.props.children.find((child) => child.type === Series);
      const [opening, card, projects, ending, last] = series.props.children;
      assert.equal(opening.type, Series.Sequence);
      assert.equal(opening.props.durationInFrames, frames.opening);
      assert.equal(opening.props.children[0].type, openingVariant === "brand" ? Brand : Top1);
      assert.equal(opening.props.children[2].props.src, "audio/opening.mp3");
      if (hasIntro || hasInvite) {
        assert.equal(card.type, Series.Sequence);
        assert.equal(card.props.durationInFrames, frames.museIntro + frames.museInvite);
        assert.equal(card.props.children[0].type, Muse);
        assert.equal(card.props.children[1] && card.props.children[1].props.src, hasIntro ? "audio/muse-intro.mp3" : false);
        const invite = card.props.children[2];
        assert.equal(Boolean(invite), hasInvite);
        if (hasInvite) {
          assert.equal(invite.type, Sequence);
          assert.equal(invite.props.from, frames.museIntro);
          assert.equal(invite.props.durationInFrames, frames.museInvite);
          assert.equal(invite.props.children.props.src, "audio/muse-invite.mp3");
        }
      } else assert.equal(card, false);
      assert.equal(projects.length, 5);
      projects.forEach((project, i) => {
        assert.equal(project.type, Series.Sequence);
        assert.equal(project.props.durationInFrames, frames.projects[i]);
        assert.equal(project.props.children[0].props.project, data.defaultProjects[i]);
        assert.equal(project.props.children[2].props.src, `audio/project-${i + 1}.mp3`);
      });
      assert.equal(ending.props.children[2].props.src, "audio/ending.mp3");
      assert.equal(last.props.durationInFrames, 90);
    }
  }
});

test("the single card displays the character, explanation, code and all conditions", () => {
  const { MuseInvite } = component("../src/components/MuseInvite.tsx", {
    remotion: { AbsoluteFill: (props) => React.createElement("div", props), Img: (props) => React.createElement("img", props), staticFile: (path) => path },
    "./EndCard": { MUSE_INVITE_CODE: "EDIHFA" },
  });
  const markup = renderToStaticMarkup(React.createElement(MuseInvite));
  assert.match(markup, /<img[^>]*src="images\/muse-character\.webp"/);
  assert.equal((markup.match(/<img\b/g) || []).length, 1);
  for (const text of ["作業を任せるAI", "調べものや作業", "代わりに進めてくれるAI", "EDIHFA", "10億トークン", "設定", "トークンを使う", "新規登録から48時間以内", "私にも特典が入る招待コードです", "muse.ai/join"]) {
    assert.ok(markup.includes(text), text);
    assert.equal(markup.split(text).length - 1, 1, `${text} appears once`);
  }
  assert.doesNotMatch(markup, /opacity:0|visibility:hidden|display:none|scale\(/);
});
