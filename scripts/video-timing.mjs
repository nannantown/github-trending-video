/** Frame arithmetic shared by narration validation and the Remotion composition.
 * Keep the measured first code scene and full three-second final card inside 59 seconds.
 */
export const FPS = 30;
export const ENDCARD_FRAMES = 90;
export const MAX_TOTAL_FRAMES = 59 * FPS;
export const MAX_MAIN_FRAMES = MAX_TOTAL_FRAMES - ENDCARD_FRAMES;
export const MUSE_AUDIO_KEY = "muse-invite";
export const clipFrames = (key, seconds) => {
  const frames = Math.ceil(seconds * FPS) + (key === "ending" ? 30 : 15);
  return key === MUSE_AUDIO_KEY ? Math.max(3 * FPS, frames) : frames;
};
// Missing key means an older bundle: its timeline and cover must stay unchanged.
export const museIntroFrames = (durations = {}) => Object.hasOwn(durations, MUSE_AUDIO_KEY) ? clipFrames(MUSE_AUDIO_KEY, durations[MUSE_AUDIO_KEY]) : 0;
export const coverFrameForDurations = (durations = {}) => museIntroFrames(durations) + 60;
export const coverOffsetForDurations = (durations = {}) => museIntroFrames(durations) ? Math.round(coverFrameForDurations(durations) * 1000 / FPS) : 7000;
export const mainNarrationFrames = (durations) => Object.entries(durations).reduce((total, [key, seconds]) => total + clipFrames(key, seconds), 0);
