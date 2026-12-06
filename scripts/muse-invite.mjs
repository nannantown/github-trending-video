/** Introduce what Muse does before offering its referral code. */
export const MUSE_INTRO_NARRATION = "作業を任せるAI、Museって知ってる？";
export const MUSE_INVITE_NARRATION = "10億トークンの招待コードはこちら。";
export const BASE_OPENING_NARRATION = "今日のGitHub Trending。注目リポジトリトップ5を紹介します。";

// Previously generated data may already contain a preview of the final card.
// Remove it rather than promising "at the end" after the code was just shown.
export const LEGACY_MUSE_INVITE_TEASERS = [
  "お得なMuseの招待コードはこちら。10億トークンがもらえます。",
  "動画の最後に、Museの10億トークンがもらえる招待コードを紹介します。",
  "動画の最後に、Museの特典がもらえる招待コードを紹介します。",
  "最後に、Museの特典がもらえる招待コードを載せています。",
];
export function withoutMuseInviteTeaser(opening = BASE_OPENING_NARRATION) {
  let text = opening.trim();
  const prefixes = [MUSE_INTRO_NARRATION, MUSE_INVITE_NARRATION, ...LEGACY_MUSE_INVITE_TEASERS];
  while (prefixes.some((prefix) => text.startsWith(prefix))) {
    text = text.slice(prefixes.find((prefix) => text.startsWith(prefix)).length).trimStart();
  }
  return text || BASE_OPENING_NARRATION;
}
