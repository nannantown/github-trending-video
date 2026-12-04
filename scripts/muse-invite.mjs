/** The opening promises the invite code shown by the unchanged end card. */
export const MUSE_INVITE_TEASER = "動画の最後に、Museの10億トークンがもらえる招待コードを紹介します。";
export const BASE_OPENING_NARRATION = "今日のGitHub Trending。注目リポジトリトップ5を紹介します。";

export function withMuseInviteTeaser(opening = BASE_OPENING_NARRATION) {
  const text = opening.trim();
  return text.startsWith(MUSE_INVITE_TEASER) ? text : `${MUSE_INVITE_TEASER}${text}`;
}

export const DEFAULT_OPENING_NARRATION = withMuseInviteTeaser();
