import { DEFAULT_TYPER, type TyperSettings } from "@/bridge";

/** What every human preset shares; the draft, shortcut and deadline are left alone. */
const HUMAN = {
  realKeys: true,
  thinkPauses: true,
  thinkAfterSentence: true,
  thinkInLongSentence: true,
  pairTiming: 0.8,
  wordFamiliarity: 0.7,
};

export type PresetName = "careful" | "casual" | "rushed";

export const PRESETS: Record<PresetName, Partial<TyperSettings>> = {
  careful: {
    ...HUMAN, wpm: 45, paceVariation: 0.15, typoRate: 0.02, typoDefer: false,
    thinkMaxSecs: 4, commaPauseMs: 320, paragraphPauseMs: 2500, burstiness: 0.25, fatigue: 0.08,
    typoNeighbour: 10, typoSwap: 3, typoDouble: 2, typoSkip: 1, typoShift: 1, typoRow: 1,
    noticeLate: 0.1, wordDelete: 0.2, secondThoughts: 0.08, holdMs: 90, holdSpread: 0.3, rollover: 0.1,
  },
  casual: {
    ...HUMAN, wpm: 65, paceVariation: 0.25, typoRate: 0.04, typoDefer: false,
    thinkMaxSecs: 2.5, commaPauseMs: 220, paragraphPauseMs: 1500, burstiness: 0.5, fatigue: 0.1,
    typoNeighbour: 10, typoSwap: 5, typoDouble: 3, typoSkip: 3, typoShift: 2, typoRow: 2,
    noticeLate: 0.3, wordDelete: 0.35, secondThoughts: 0.05, holdMs: 75, holdSpread: 0.45, rollover: 0.3,
  },
  rushed: {
    ...HUMAN, wpm: 95, paceVariation: 0.35, typoRate: 0.07, typoDefer: false,
    thinkMaxSecs: 1.5, commaPauseMs: 100, paragraphPauseMs: 700, burstiness: 0.7, fatigue: 0.15,
    typoNeighbour: 10, typoSwap: 8, typoDouble: 4, typoSkip: 5, typoShift: 4, typoRow: 3,
    noticeLate: 0.5, wordDelete: 0.45, secondThoughts: 0.01, holdMs: 60, holdSpread: 0.5, rollover: 0.5,
  },
};

export const activePreset = (draft: TyperSettings): PresetName | null =>
  (Object.keys(PRESETS) as PresetName[]).find((name) =>
    Object.entries(PRESETS[name]).every(
      ([key, value]) => draft[key as keyof TyperSettings] === value,
    ),
  ) ?? null;

/** Everything about how it types, back to how a new typer comes. */
export const factory = (draft: TyperSettings): TyperSettings => ({
  ...DEFAULT_TYPER,
  text: draft.text,
  hotkey: draft.hotkey,
});
