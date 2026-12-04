/** Frame arithmetic shared by narration validation and the Remotion composition.
 * Keep the full three-second code card promised by the opening inside 59 seconds.
 */
export const FPS = 30;
export const ENDCARD_FRAMES = 90;
export const MAX_TOTAL_FRAMES = 59 * FPS;
export const MAX_MAIN_FRAMES = MAX_TOTAL_FRAMES - ENDCARD_FRAMES;
export const clipFrames = (key, seconds) => Math.ceil(seconds * FPS) + (key === "ending" ? 30 : 15);
export const mainNarrationFrames = (durations) => Object.entries(durations).reduce((total, [key, seconds]) => total + clipFrames(key, seconds), 0);
