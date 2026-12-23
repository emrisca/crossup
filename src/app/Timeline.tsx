import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { call, type View } from "@/bridge";
import { Card } from "./AutoClickerTab";
import { NumberField } from "./NumberField";
import { pushUndo } from "./undo";

type Recorded =
  | { kind: "move"; t: number; x: number; y: number }
  | { kind: "button"; t: number; x: number; y: number; button: string; down: boolean }
  | { kind: "wheel"; t: number; x: number; y: number; amount: number }
  | { kind: "key"; t: number; scan: number; down: boolean };

/** The list is for fine-tuning; a long recording is trimmed or capped first. */
const SHOWN = 200;
const LANES = ["move", "button", "key", "wheel"] as const;
const LANE_NAMES = { move: "Mouse", button: "Click", key: "Key", wheel: "Wheel" };

const at = (ms: number) => `${(ms / 1_000).toFixed(2)} s`;

export function Timeline({
  id,
  duration,
  events: count,
  keys,
  busy,
  run,
  onError,
}: {
  id: string;
  duration: number;
  events: number;
  keys: View["keys"];
  busy: boolean;
  run: (command: string, args?: Record<string, unknown>) => Promise<void>;
  onError: (message: string | null) => void;
}) {
  const [events, setEvents] = useState<Recorded[]>([]);
  const [range, setRange] = useState<[number, number]>([0, duration]);
  const [cap, setCap] = useState(500);
  const [converted, setConverted] = useState(false);
  const [revision, setRevision] = useState(0);

  // Read again whenever the recording changes, including by an undo.
  useEffect(() => {
    let live = true;
    void call<Recorded[]>("get_recording", { id })
      .then((next) => {
        if (live && Array.isArray(next)) setEvents(next);
      })
      .catch((reason) => onError(String(reason)));
    setRange([0, duration]);
    return () => {
      live = false;
    };
  }, [id, duration, count, revision, onError]);

  useEffect(() => setConverted(false), [id]);

  const edit = useCallback(
    (change: Record<string, unknown>, said: string) => {
      onError(null);
      void run("edit_recording", { id, edit: change }).then(() => {
        setRevision((n) => n + 1);
        pushUndo(said, () => run("undo_delete").then(() => setRevision((n) => n + 1)));
      });
    },
    [id, run, onError],
  );

  const name = (event: Recorded) => {
    if (event.kind === "key") {
      const label = keys.find((key) => key.scan === event.scan)?.label ?? `key ${event.scan}`;
      return `${label} ${event.down ? "down" : "up"}`;
    }
    if (event.kind === "button") {
      return `${event.button} ${event.down ? "down" : "up"} at ${event.x}, ${event.y}`;
    }
    if (event.kind === "wheel") return `scroll ${event.amount}`;
    return `move to ${event.x}, ${event.y}`;
  };

  // Every action that is not just the mouse travelling, with the wait before it.
  const actions: { event: Recorded; index: number; gap: number }[] = [];
  let last = 0;
  events.forEach((event, index) => {
    if (event.kind === "move") return;
    actions.push({ event, index, gap: event.t - last });
    last = event.t;
  });

  const [from, to] = range;
  const length = Math.max(1, duration);
  const whole = from <= 0 && to >= duration;

  return (
    <Card title="Timeline" note="Trim, retime or turn this recording into macro blocks. Changes can be undone.">
      <svg
        className="hb__timeline"
        viewBox="0 0 1000 80"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${events.length} actions over ${at(duration)}`}
      >
        {events.map((event, index) => (
          <rect
            key={index}
            x={(event.t / length) * 997}
            y={LANES.indexOf(event.kind) * 20 + 4}
            width={event.kind === "move" ? 1 : 3}
            height={12}
          />
        ))}
        <rect className="hb__timeline-cut" x={0} y={0} width={(from / length) * 1000} height={80} />
        <rect className="hb__timeline-cut" x={(to / length) * 1000} y={0} width={Math.max(0, 1000 - (to / length) * 1000)} height={80} />
      </svg>
      <p className="hb__card-note">{LANES.map((lane) => LANE_NAMES[lane]).join(" · ")}, top to bottom</p>

      <div className="hb__timeline-row">
        <span className="hb__field-label">Start</span>
        <input
          className="hb__range"
          type="range"
          min={0}
          max={duration}
          step={10}
          value={from}
          aria-label="Trim start"
          onChange={(e) => setRange([Math.min(Number(e.target.value), to), to])}
        />
        <span className="hb__readout">{at(from)}</span>
      </div>
      <div className="hb__timeline-row">
        <span className="hb__field-label">End</span>
        <input
          className="hb__range"
          type="range"
          min={0}
          max={duration}
          step={1}
          value={to}
          aria-label="Trim end"
          onChange={(e) => setRange([from, Math.max(Number(e.target.value), from)])}
        />
        <span className="hb__readout">{at(to)}</span>
      </div>

      <div className="hb__row-actions">
        <Button type="button" size="sm" variant="outline" disabled={busy || whole}
          onClick={() => edit({ kind: "trim", from, to }, "Trimmed the recording")}>
          Trim to selection
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy}
          onClick={() => edit({ kind: "speed", factor: 2 }, "Made the recording twice as fast")}>
          2× faster
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy}
          onClick={() => edit({ kind: "speed", factor: 0.5 }, "Made the recording half as fast")}>
          2× slower
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy}
          onClick={() => edit({ kind: "capGaps", ms: cap }, "Shortened the pauses")}>
          Cap pauses at
        </Button>
        <NumberField label="Longest pause in milliseconds" value={cap} onValueChange={(v) => setCap(Math.max(0, v))} />
        <span className="hb__field-label">ms</span>
        <span className="hb__spacer" />
        <Button type="button" size="sm" disabled={busy}
          onClick={() => {
            onError(null);
            setConverted(false);
            void call("convert_recording", { id })
              // Through `run` so the macro list on screen picks it up.
              .then(() => run("snapshot"))
              .then(() => setConverted(true))
              .catch((reason) => onError(String(reason)));
          }}>
          Convert to macro
        </Button>
      </div>
      {converted && <p className="hb__card-note">Added to the Macros tab.</p>}

      <div className="hb__timeline-list">
        {actions.slice(0, SHOWN).map(({ event, index, gap }) => (
          <div className="hb__timeline-action" key={`${index}-${event.t}`}>
            <span className="hb__readout">{at(event.t)}</span>
            <span className="hb__timeline-name">{name(event)}</span>
            <span className="hb__field-label">wait before</span>
            <Delay
              value={gap}
              disabled={busy}
              label={`Wait before ${name(event)}, in milliseconds`}
              onSave={(ms) => edit({ kind: "gap", index, ms }, "Changed a delay")}
            />
            <span className="hb__field-label">ms</span>
          </div>
        ))}
        {actions.length > SHOWN && (
          <p className="hb__card-note">The first {SHOWN} of {actions.length} actions are listed.</p>
        )}
      </div>
    </Card>
  );
}

/** A delay is saved when the person has finished typing it, not on each digit. */
function Delay({ value, label, disabled, onSave }: {
  value: number;
  label: string;
  disabled: boolean;
  onSave: (ms: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const ms = Math.max(0, Math.round(Number(text)));
    if (Number.isFinite(ms) && ms !== value) onSave(ms);
  };
  return (
    <input
      className="hb__field hb__timeline-delay"
      inputMode="numeric"
      aria-label={label}
      disabled={disabled}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
