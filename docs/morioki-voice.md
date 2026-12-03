# ナレーションは morioki に統一する

2026-12-03 オーナー指示「全部この声に今後なるように調整して」により、AI Trend Daily の新しく生成する日次動画は morioki（ノーマル）に固定する。YouTube 用の冒頭が異なる版も、同じナレーション音声を使う。

12/3 の旧声の投稿は、GitHub の予備起動が03:25 JSTまで遅れ、前日の定時実行を直近12時間の外として見落とし、翌朝の回を先に公開したもの。さらに、その回では公式Docker画像の取得がEOFで2回失敗し、従来の逃げ道によりEdgeのNanamiで生成された。08:00の定時実行はmoriokiを生成できたが、既に公開記録があったので投稿を止めた。

## 今後の動き

- `generate-audio.mjs` は morioki を必須にする。失敗時に別の声を作らない。`TTS_VOICE=edge` や `--voice=keita` などの別の声の指定も拒否する。本番ワークフローは `TTS_VOICE=morioki` 固定で、リポジトリ変数による旧声への切り替えは廃止する。
- 1区間につき最大2回、ナレーション全体で4分以内。長い回は従来と同じく話速1.3から1.45へ1回だけ作り直し、59秒の制限を守る。読み辞書・字幕の原文は変えない。
- Engineの準備は `scripts/aivis-engine.mjs`。公式の固定版 `cpu-1.3.0` の画像取得を最大3回再試行し、準備失敗を明示的に保存する。Docker起動時の暗黙の再取得はしない。準備開始からmorioki読み込みまで合計5分を上限とし、起動成功の記録と実際のmorioki初期化の両方を待つ。
- それでも使えなければ、動画の描画・公開の前に赤で止まる。別の声で出すより同じ声を守る、という今回の指示に合わせた動作。生成失敗時は以前の音声長・字幕の成功ファイルも残さない。
- 予備起動は `scripts/backup-gate.mjs` で08:00 JSTの放送日を計算し、その日の07:30 JSTから24時間の定時実行を確認する。日付をまたいで遅れた回から翌朝分を先に公開しない。API取得失敗も推測で投稿せず止める。
- Instagramの再試行は従来どおり保存済みの同じ動画を使い、新しい声で作り直したり、公開済み動画を置き換えたりしない。

## 確認と戻し方

`scripts/generate-audio.test.mjs` は、morioki失敗時に別の声で成功しないこと・準備失敗と旧声指定の拒否・古い成功ファイルの除去・読み辞書と字幕を確認する。`scripts/aivis-engine.test.mjs` はEOFの再試行と上限、準備失敗が起動済みと誤認されないこと、morioki初期化を確認する。`scripts/backup-gate.test.mjs` は12/3 03:25の遅延起動と08:00の境界を再現する。

変更を戻すにはこの変更コミットをrevertするPRを作る。ただし、旧声への自動切り替えと古い12時間の判定も復活するため、オーナーが方針を変える場合に限る。

一次資料（2026-12-03確認）: [GitHub Actionsの実行一覧API](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow)、[Docker image pull](https://docs.docker.com/reference/cli/docker/image/pull/)、[AivisSpeech Engine公式README](https://github.com/Aivis-Project/AivisSpeech-Engine)。
