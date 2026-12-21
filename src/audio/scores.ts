export const STEPS_PER_BAR = 16;

const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
const MINOR = [0, 2, 3, 5, 7, 8, 10] as const;
const DORIAN = [0, 2, 3, 5, 7, 9, 10] as const;
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10] as const;

export type Voice = "pan" | "flute" | "reed" | "bell";
/** One entry per sixteenth note: a scale degree, or null for silence. */
type Bar = readonly (number | null)[];

export interface Score {
  bpm: number;
  /** MIDI note of the first scale degree. */
  root: number;
  scale: readonly number[];
  /** Scale degree each bar's chord is built on. */
  progression: readonly number[];
  verse: readonly Bar[];
  chorus: readonly Bar[];
  voice: Voice;
  kick: string;
  snare: string;
  bass: string;
}

/** Reads "0 . 2 -" style notation: numbers are scale degrees, anything else is silence. */
function bars(...lines: string[]): Bar[] {
  return lines.map((line) => {
    const steps = line.trim().split(/\s+/).map((token) => (/^-?\d+$/.test(token) ? Number(token) : null));
    if (steps.length !== STEPS_PER_BAR) throw new Error(`Bar has ${steps.length} steps, expected ${STEPS_PER_BAR}: "${line}"`);
    return steps;
  });
}

/** Clawd's theme. Every act sings it in its own scale, tempo and voice, so the game sounds like one piece. */
const THEME = bars(
  "0 . . 2 . . 4 . 5 . 4 . 2 . . .",
  "4 . . 2 . . 0 . 1 . . . . . . .",
  "0 . . 2 . . 4 . 7 . 5 . 4 . . .",
  "5 . . 4 . . 2 . 1 . . . 2 . . .",
);
const ANSWER = bars(
  "7 . . . 5 . 7 . . . 5 . 4 . . .",
  "5 . . . 4 . 5 . . . 4 . 2 . . .",
  "4 . . . 2 . 4 . 5 . . . 7 . 8 .",
  "9 . . 8 . . 7 . . . . . 4 . . .",
);
const CHASE = bars(
  "0 . 0 . 1 . 0 . 3 . 0 . 1 . 0 .",
  "0 . 0 . 1 . 3 . 4 . . . 3 . . .",
  "0 . 0 . 1 . 0 . 5 . 4 . 3 . 1 .",
  "0 . . . . . 7 . 5 . 4 . 3 . 1 .",
);
const CHASE_ANSWER = bars(
  "7 . . . 7 . 8 . 7 . . . 5 . . .",
  "4 . . . 4 . 5 . 4 . . . 3 . . .",
  "7 . . . 8 . 7 . 5 . 4 . 5 . 7 .",
  "8 . 7 . 5 . 4 . 3 . 1 . 0 . . .",
);

/** Jingle Bells (1857), in the public domain. */
const SLEIGH_VERSE = bars(
  "2 . . . 2 . . . 2 . . . . . . .",
  "2 . . . 2 . . . 2 . . . . . . .",
  "2 . . . 4 . . . 0 . . . . . 1 .",
  "2 . . . . . . . . . . . . . . .",
  "3 . . . 3 . . . 3 . . . . . 3 .",
  "3 . . . 2 . . . 2 . . . 2 . 2 .",
  "2 . . . 1 . . . 1 . . . 2 . . .",
  "1 . . . . . . . 4 . . . . . . .",
);

const TROPICAL = { kick: "x..x..x.x..x..x.", snare: "....x.......x..x", bass: "x..x..x...x.x..." };
const SLOW = { kick: "x.........x.....", snare: "........x.......", bass: "x.....x...x....." };
const DRIVING = { kick: "x...x...x...x...", snare: "....x.......x...", bass: "x.x.x.x.x.x.x.x." };

/** One per act, in the same order as the visual themes. */
export const ACT_SCORES: readonly Score[] = [
  { bpm: 104, root: 60, scale: MAJOR, progression: [0, 4, 3, 4, 5, 3, 1, 4], verse: THEME, chorus: ANSWER, voice: "pan", ...TROPICAL },
  { bpm: 88, root: 57, scale: MINOR, progression: [0, 5, 2, 6, 3, 0, 5, 4], verse: THEME, chorus: ANSWER, voice: "flute", ...SLOW },
  { bpm: 122, root: 62, scale: MINOR, progression: [0, 0, 5, 6, 3, 5, 6, 4], verse: THEME, chorus: ANSWER, voice: "reed", ...DRIVING },
  { bpm: 112, root: 65, scale: DORIAN, progression: [0, 3, 6, 3, 2, 3, 0, 4], verse: THEME, chorus: ANSWER, voice: "bell", ...TROPICAL },
];
export const BOSS_SCORE: Score = {
  bpm: 138, root: 52, scale: PHRYGIAN, progression: [0, 0, 1, 0, 3, 3, 1, 1], verse: CHASE, chorus: CHASE_ANSWER, voice: "reed", ...DRIVING,
};
export const MENU_SCORE: Score = { ...ACT_SCORES[0], bpm: 92 };
export const FESTIVE_MENU_SCORE: Score = { ...MENU_SCORE, bpm: 108, progression: [0, 0, 0, 0, 3, 0, 1, 4], verse: SLEIGH_VERSE, chorus: SLEIGH_VERSE };

/** Turns a scale degree, which may run past the octave either way, into a MIDI note. */
export function noteAt({ root, scale }: Pick<Score, "root" | "scale">, degree: number): number {
  const octave = Math.floor(degree / scale.length);
  return root + octave * 12 + scale[degree - octave * scale.length];
}

export const chordAt = (score: Score, bar: number): number[] => {
  const base = score.progression[bar % score.progression.length];
  return [0, 2, 4].map((third) => noteAt(score, base + third));
};
