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

test("the actual composition starts with the measured code scene in both variants, followed by their regular intro", () => {
  const Sequence = () => null;
  const Series = Object.assign(() => null, { Sequence });
  const Muse = () => null, Brand = () => null, Top1 = () => null;
  const { TrendingVideo } = component("../src/compositions/TrendingVideo.tsx", {
    remotion: { AbsoluteFill: "main", Audio: "audio", Series, staticFile: (path) => path },
    "../components/Opening": { Opening: Brand }, "../components/OpeningTop1": { OpeningTop1: Top1 },
    "../components/MuseInvite": { MuseInvite: Muse }, "../components/ProjectCard": { ProjectCard: () => null },
    "../components/Ending": { Ending: () => null }, "../components/EndCard": { EndCard: () => null },
    "../components/Subtitle": { Subtitle: () => null }, "../data": data,
  });
  const audioDurations = { "muse-invite": 3.93, opening: 3, "project-1": 3, "project-2": 3, "project-3": 3, "project-4": 3, "project-5": 3, ending: 3 };
  for (const openingVariant of ["brand", "top1"]) {
    const element = TrendingVideo({ projects: data.defaultProjects, audioDurations, openingVariant });
    const series = element.props.children.find((child) => child.type === Series);
    const [first, regular, projects, ending, last] = series.props.children;
    assert.equal(first.type, Sequence);
    assert.equal(first.props.durationInFrames, Math.ceil(3.93 * 30) + 15);
    assert.equal(first.props.children[0].type, Muse);
    assert.equal(first.props.children[1].props.src, "audio/muse-invite.mp3");
    assert.equal(regular.props.children[0].type, openingVariant === "brand" ? Brand : Top1);
    assert.equal(projects.length, 5);
    assert.equal(ending.props.children[2].props.src, "audio/ending.mp3");
    assert.equal(last.props.durationInFrames, 90);
  }
});

test("the actual first card renders code and conditions immediately without a hidden entrance", () => {
  const { MuseInvite } = component("../src/components/MuseInvite.tsx", {
    remotion: { AbsoluteFill: (props) => React.createElement("div", props) },
    "./EndCard": { MUSE_INVITE_CODE: "EDIHFA" },
  });
  const markup = renderToStaticMarkup(React.createElement(MuseInvite));
  for (const text of ["EDIHFA", "お得なMuseの", "招待コードはこちら", "10億トークン", "48時間以内", "私にも特典"]) assert.ok(markup.includes(text));
  assert.ok(markup.includes("font-size:200px"));
  assert.doesNotMatch(markup, /opacity:0|visibility:hidden|display:none|scale\(/);
});
