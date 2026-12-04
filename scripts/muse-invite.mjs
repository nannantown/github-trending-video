/** A dedicated first scene shows the code while this narration plays. */
export const MUSE_INVITE_NARRATION = "お得なMuseの招待コードはこちら。10億トークンがもらえます。";
export const BASE_OPENING_NARRATION = "今日のGitHub Trending。注目リポジトリトップ5を紹介します。";

// Previously generated data may already contain a preview of the final card.
// Remove it rather than promising "at the end" after the code was just shown.
export const LEGACY_MUSE_INVITE_TEASERS = [
  "動画の最後に、Museの10億トークンがもらえる招待コードを紹介します。",
  "動画の最後に、Museの特典がもらえる招待コードを紹介します。",
  "最後に、Museの特典がもらえる招待コードを載せています。",
];
export function withoutMuseInviteTeaser(opening = BASE_OPENING_NARRATION) {
  let text = opening.trim();
  const prefixes = [MUSE_INVITE_NARRATION, ...LEGACY_MUSE_INVITE_TEASERS];
  while (prefixes.some((prefix) => text.startsWith(prefix))) {
    text = text.slice(prefixes.find((prefix) => text.startsWith(prefix)).length).trimStart();
  }
  return text || BASE_OPENING_NARRATION;
}
