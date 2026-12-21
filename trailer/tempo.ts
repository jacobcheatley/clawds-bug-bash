export const BPM = 120;
export const BEATS_PER_BAR = 4;
export const SECONDS_PER_BEAT = 60 / BPM;
/** The film moves in steps of this many a second, whatever frame rate it is written at. */
export const TICKS_PER_SECOND = 60;

export const toSeconds = (beats: number): number => beats * SECONDS_PER_BEAT;
export const toBeats = (seconds: number): number => seconds / SECONDS_PER_BEAT;
