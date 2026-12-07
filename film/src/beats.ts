// Beat grid from analysis/beat_data.json (124.00 BPM). Times stay in float seconds until the last step.
export const FPS = 30;
export const T0 = 0.2804;
export const BEAT = 0.48386;
export const beatT = (n: number) => T0 + n * BEAT;
export const beatF = (n: number) => Math.round(beatT(n) * FPS);
// Music edit: film beats 0..160 play source beats 0..160; film beat 160+ plays source beat 336+ (a 176-beat phrase skip).
export const EDIT_BEAT = 160;
export const SKIP_BEATS = 176;
export const END_BEAT = 276;
export const DURATION = beatF(END_BEAT) + Math.round(2 * FPS);
