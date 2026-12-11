/** Frame arithmetic shared by narration validation and the Remotion composition.
 * Keep the measured Muse clips, consolidated card and full final card inside 59 seconds.
 */
export const FPS = 30;
export const ENDCARD_FRAMES = 90;
export const MAX_TOTAL_FRAMES = 59 * FPS;
export const MAX_MAIN_FRAMES = MAX_TOTAL_FRAMES - ENDCARD_FRAMES;
export const MUSE_AUDIO_KEY = "muse-invite";
export const MUSE_INTRO_AUDIO_KEY = "muse-intro";
// ProjectCard finishes its detail/star reveals at local frame 120.
export const TOP1_COVER_LOCAL_FRAME = 120;
export const clipFrames = (key, seconds) => {
  const frames = Math.ceil(seconds * FPS) + (key === "ending" ? 30 : 15);
  return key === MUSE_AUDIO_KEY ? Math.max(3 * FPS, frames) : frames;
};
// Missing key means an older bundle: its timeline and cover must stay unchanged.
export const museIntroFrames = (durations = {}) => Object.hasOwn(durations, MUSE_AUDIO_KEY) ? clipFrames(MUSE_AUDIO_KEY, durations[MUSE_AUDIO_KEY]) : 0;
// Absent on archived code-first videos: never insert a new scene into their timeline.
export const museExplanationFrames = (durations = {}) => Object.hasOwn(durations, MUSE_INTRO_AUDIO_KEY) ? clipFrames(MUSE_INTRO_AUDIO_KEY, durations[MUSE_INTRO_AUDIO_KEY]) : 0;
export const coverFrameForDurations = (durations = {}) => {
  // Preserve the legacy preview helper; actual legacy posts/retries retain 7000 ms below.
  if (!Object.hasOwn(durations, MUSE_AUDIO_KEY)) return 60;
  for (const key of [...(Object.hasOwn(durations, MUSE_INTRO_AUDIO_KEY) ? [MUSE_INTRO_AUDIO_KEY] : []), MUSE_AUDIO_KEY, "opening", "project-1"]) {
    if (!Number.isFinite(durations[key]) || durations[key] <= 0) {
      throw new Error(`TOP1 cover needs a positive measured ${key} duration`);
    }
  }
  if (clipFrames("project-1", durations["project-1"]) <= TOP1_COVER_LOCAL_FRAME) {
    throw new Error("TOP1 card is too short for its completed cover frame; refusing an unfinished or different scene");
  }
  return clipFrames("opening", durations.opening) + museExplanationFrames(durations) + museIntroFrames(durations) + TOP1_COVER_LOCAL_FRAME;
};
// Floor milliseconds so ffmpeg's accurate seek cannot round beyond the chosen frame,
// including when the completed cover is TOP1's last frame.
export const coverOffsetForDurations = (durations = {}) => Object.hasOwn(durations, MUSE_AUDIO_KEY) ? Math.floor(coverFrameForDurations(durations) * 1000 / FPS) : 7000;
export const mainNarrationFrames = (durations) => Object.entries(durations).reduce((total, [key, seconds]) => total + clipFrames(key, seconds), 0);
