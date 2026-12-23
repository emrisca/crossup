import { Button } from "@/components/ui/button";
import { useRef, useState } from "react";
import type { TyperSettings } from "@/bridge";

const PASSAGE =
  "The meeting moved to Thursday, so we have a little more time. I still want the " +
  "draft by Tuesday: read it twice, check the numbers, and tell me what is missing. " +
  "If the budget changes again, we will need a new plan.";

type Stroke = { key: string; code: string; down: number; up?: number };

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const round = (value: number, step: number) => Math.round(value / step) * step;

/** Settings that describe how these keys were pressed. */
function measure(strokes: Stroke[]): Partial<TyperSettings> | null {
  const typed = strokes.filter((s) => s.key.length === 1);
  if (typed.length < 60) return null;
  const gaps = strokes.slice(1).map((s, i) => ({ ms: s.down - strokes[i].down, after: strokes[i].key }));
  // Anything over a second is a stop to think, not the rhythm of the hands.
  const flowing = gaps.filter((g) => g.ms < 1000).map((g) => g.ms);
  const typical = median(flowing);
  if (!typical) return null;
  const spread = median(flowing.map((ms) => Math.abs(ms - typical))) / typical;
  const thinking = gaps.filter((g) => g.ms >= 1000).map((g) => g.ms / 1000);
  const commas = gaps.filter((g) => g.after === " " && g.ms < 3000).map((g) => g.ms);
  const afterComma = strokes
    .slice(2)
    .flatMap((s, i) => (/[,;:]/.test(strokes[i].key) && strokes[i + 1].key === " " ? [s.down - strokes[i + 1].down] : []));

  // Each run of backspaces is one mistake, however long it took to notice.
  let fixes = 0;
  let late = 0;
  let words = 0;
  let run = 0;
  for (const stroke of [...strokes, { key: "", code: "", down: 0, ctrl: false }]) {
    if (stroke.key === "Backspace") run += 1;
    else {
      if (run > 0) fixes += 1;
      if (run > 1) late += 1;
      run = 0;
    }
    if (stroke.key === "WordBackspace") words += 1;
  }
  const holds = strokes.flatMap((s) => (s.up ? [s.up - s.down] : []));
  const overlapped = typed.slice(1).filter((s, i) => (typed[i].up ?? 0) > s.down).length;
  const mistakes = fixes + words;

  return {
    wpm: clamp(round(12_000 / typical, 5), 20, 200),
    paceVariation: clamp(round(spread / 2, 0.01), 0.05, 0.5),
    typoRate: clamp(round(mistakes / typed.length, 0.01), 0, 0.15),
    noticeLate: mistakes ? round(late / mistakes, 0.05) : 0,
    wordDelete: mistakes ? round(words / mistakes, 0.05) : 0,
    thinkPauses: thinking.length > 0,
    thinkMaxSecs: thinking.length ? clamp(round(Math.max(...thinking), 0.5), 0.5, 8) : 2.5,
    commaPauseMs: clamp(round(median(afterComma) - median(commas), 20), 0, 1500),
    holdMs: clamp(round(median(holds), 5), 20, 200),
    rollover: clamp(round(overlapped / typed.length, 0.05), 0, 0.8),
    realKeys: true,
    typoDefer: false,
  };
}

/** Type a passage once; the typer takes its habits from how you did it. */
export function TyperProfile({ onApply }: { onApply: (patch: Partial<TyperSettings>) => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const strokes = useRef<Stroke[]>([]);

  const restart = () => {
    strokes.current = [];
    setText("");
    setResult(null);
  };

  const use = () => {
    const found = measure(strokes.current);
    if (!found) {
      setResult("Type a bit more first: at least 60 characters.");
      return;
    }
    onApply(found);
    setResult(
      `Using your typing: ${found.wpm} words a minute, ${Math.round((found.typoRate ?? 0) * 100)}% mistakes, ` +
        `${found.holdMs} ms key presses.`,
    );
  };

  return (
    <div style={{ marginTop: 10 }}>
      <p className="hb__card-note">
        Type this as you normally would, mistakes and fixes included. It stays on this computer and only the
        numbers are kept.
      </p>
      <p className="hb__card-note" style={{ userSelect: "none" }}>{PASSAGE}</p>
      <textarea
        className="hb__code hb__typer-text"
        aria-label="Type the passage here"
        value={text}
        spellCheck={false}
        onPaste={(event) => event.preventDefault()}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.repeat) return;
          const word = event.key === "Backspace" && event.ctrlKey;
          if (event.key.length !== 1 && event.key !== "Backspace") return;
          if ((event.ctrlKey || event.metaKey) && !word) return;
          strokes.current.push({
            key: word ? "WordBackspace" : event.key,
            code: event.code,
            down: event.timeStamp,
          });
        }}
        onKeyUp={(event) => {
          const held = strokes.current.findLast((s) => s.code === event.code && s.up === undefined);
          if (held) held.up = event.timeStamp;
        }}
      />
      <div className="hb__row-actions">
        <Button variant="ghost" size="custom" type="button" className="hb__mini" onClick={use}>
          Use my typing
        </Button>
        <Button variant="ghost" size="custom" type="button" className="hb__mini" onClick={restart}>
          Start over
        </Button>
        {result && <span className="hb__field-label" role="status">{result}</span>}
      </div>
    </div>
  );
}
