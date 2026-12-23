import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  call,
  type TyperPlan,
  type TyperSettings,
  type TyperStatusView,
  type View,
  typerPause,
  typerResume,
  typerStop,
} from "@/bridge";
import { Card, Line } from "./AutoClickerTab";
import { Switch } from "./Dialogs";
import { HotkeyField } from "./HotkeyField";
import { NumberField } from "./NumberField";
import { TyperProfile } from "./TyperProfile";
import { activePreset, factory, PRESETS, type PresetName } from "./typerPresets";

const SAMPLE =
  "We shipped the update on a Friday, which everyone says not to do. It broke the " +
  "one thing nobody tested, and the release notes still claimed it worked. Next " +
  "time the checklist runs before the tag, not after it.";

const LABELS: Record<TyperStatusView["status"], string> = {
  idle: "Ready",
  typing: "Typing",
  paused: "Paused",
  done: "Finished",
  stopped: "Stopped",
  unfocused: "Stopped: the wrong window was in front",
};

/** A pace written the way the clicker writes one: per second, and the gap. */
const pace = (cps: number): string =>
  `${cps.toFixed(cps < 10 ? 1 : 0)} keys a second · one every ${Math.round(1_000 / cps)} ms`;

/** What the run is doing, in words: thinking is the run's own pause between
 *  words, told apart from a pause somebody pressed. */
const describe = (status: TyperStatusView | null): string =>
  !status ? "Ready" : status.thinking ? "Thinking" : LABELS[status.status];

/**
 * The typer: a draft, a pace, and a run that types it into whichever window is
 * in front.
 *
 * The settings live on the Rust side; this is the editing copy, saved as it is
 * changed. What the run is doing is polled rather than pushed, the same way the
 * clicker's counters are, so the tab is one loop reading one answer.
 */
export function TyperTab({
  view,
  run,
  onError,
}: {
  view: View;
  run: (command: string, args?: Record<string, unknown>) => Promise<void>;
  onError: (message: string | null) => void;
}) {
  const [draft, setDraft] = useState<TyperSettings>(view.typer);
  const [plan, setPlan] = useState<TyperPlan | null>(null);
  const [status, setStatus] = useState<TyperStatusView | null>(null);
  const sent = useRef(JSON.stringify(view.typer));
  const timer = useRef<number | null>(null);

  // The settings live on the Rust side; this draft is the editing copy. If they
  // change somewhere else, adopt the new ones rather than fight over them.
  useEffect(() => {
    const incoming = JSON.stringify(view.typer);
    if (incoming === sent.current) return;
    sent.current = incoming;
    setDraft(view.typer);
  }, [view.typer]);

  const update = useCallback(
    (patch: Partial<TyperSettings>) => {
      const next = { ...draft, ...patch };
      setDraft(next);
      if (timer.current) window.clearTimeout(timer.current);
      // A paragraph is a lot of text to write per keystroke, and a slider is a
      // stream of changes; one write after it settles is enough.
      timer.current = window.setTimeout(() => {
        sent.current = JSON.stringify(next);
        void run("save_typer", { typer: next });
      }, 350);
    },
    [draft, run],
  );

  useEffect(() => {
    let live = true;
    const tick = async () => {
      try {
        const next = await call<TyperStatusView>("typer_status");
        if (live) setStatus(next);
      } catch {
        // A preview without the engine simply has nothing to report.
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 250);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, []);

  // The estimate comes from Rust, so the number on screen is the pace the
  // driver will actually keep rather than a second opinion.
  useEffect(() => {
    if (!draft.text.trim()) {
      setPlan(null);
      return;
    }
    const id = window.setTimeout(() => {
      void call<TyperPlan>("typer_plan", { text: draft.text, settings: draft })
        .then(setPlan)
        .catch(() => setPlan(null));
    }, 250);
    return () => window.clearTimeout(id);
  }, [draft]);

  const [advanced, setAdvanced] = useState(false);
  const [profiling, setProfiling] = useState(false);
  const preset = activePreset(draft);

  const running = status?.status === "typing" || status?.status === "paused";
  const paused = status?.status === "paused";
  const percent =
    status && status.total > 0
      ? Math.min(100, Math.round((status.typed / status.total) * 100))
      : 0;
  // Words a minute as it goes, counted the way a typing test counts: five
  // characters to a word, from the wall clock.
  const wpm =
    status && status.typed > 0 && status.elapsedSecs > 0.4
      ? Math.round(status.typed / 5 / (status.elapsedSecs / 60))
      : 0;

  /** Starting writes first: the run takes one copy of the settings as it begins. */
  const start = () => {
    onError(null);
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    sent.current = JSON.stringify(draft);
    void run("save_typer", { typer: draft }).then(() => run("start_typer"));
  };
  const stop = () => {
    void typerStop()
      .then(setStatus)
      .catch(() => undefined);
  };

  return (
    <div className="hb__split">
      <section className="hb__page">
        <div className="hb__head">
          <div style={{ minWidth: 0 }}>
            <h1 className="hb__title">Typer</h1>
            <p className="hb__sub">
              {plan
                ? `${pace(plan.cps)} · ${Math.round(plan.totalMs / 1_000)}s a run${
                    plan.thinkingMs >= 500
                      ? ` · ${(plan.thinkingMs / 1_000).toFixed(1)}s of it thinking`
                      : ""
                  }`
                : "paste what you want typed"}
            </p>
          </div>
          <span className="hb__spacer" />
          <span className={`hb__pill${running ? " hb__pill--on" : ""}`}>
            <span
              className={`hb__gear-dot${running ? "" : " hb__gear-dot--off"}`}
              aria-hidden="true"
            />
            {describe(status)}
          </span>
        </div>

        <div className="hb__actions">
          {running ? (
            <Button type="button" variant="destructive" onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button type="button"
              disabled={!view.typer_enabled || !draft.text.trim()}
              onClick={() => {
                if (view.typer_enabled && draft.text.trim()) start();
              }}
            >
              Start typing
            </Button>
          )}
          <HotkeyField
            label="Start shortcut"

            value={draft.hotkey}
            onChange={(hotkey) => update({ hotkey })}
          />
        </div>

        {status?.status === "unfocused" && (
          <p className="hb__warn">
            The window in front was not the one the run started in, or Crossup itself
            was still in front when the countdown ended, so nothing was typed. Press
            Start, then click into the window that should receive the text.
          </p>
        )}

        <Card
          lead
          title="Text to type"

        >
          <textarea
            className="hb__code hb__typer-text"
            value={draft.text}
            onChange={(event) => update({ text: event.target.value })}
            placeholder="Paste or write what should be typed…"
            aria-label="Text to type"
            spellCheck
            readOnly={running}
          />
          <div className="hb__row-actions">
            <span className="hb__field-label">
              {plan
                ? `${plan.words} ${plan.words === 1 ? "word" : "words"} · ${plan.chars} keystrokes`
                : draft.text.trim() ? null : "No text entered"}
            </span>
            <span className="hb__spacer" />
            {!draft.text && (
              <Button variant="ghost" size="custom" type="button" className="hb__mini" onClick={() => update({ text: SAMPLE })}>
                Use a sample
              </Button>
            )}
            <Button variant="ghost" size="custom"
              type="button"
              className="hb__mini"
              disabled={running || !draft.text}
              onClick={() => update({ text: "" })}
            >
              Clear
            </Button>
          </div>
        </Card>

        <Card title="Human typing">
          <div className="hb__row-actions" style={{ marginTop: 0 }}>
            <Button type="button" disabled={running} onClick={() => update(PRESETS.casual)}>
              Mimic human typing
            </Button>
            {(Object.keys(PRESETS) as PresetName[]).map((name) => (
              <Button variant="outline" type="button" key={name} disabled={running}
                aria-pressed={preset === name}
                style={preset === name ? { boxShadow: "inset 0 -3px 0 var(--accent)" } : undefined}
                onClick={() => update(PRESETS[name])}
              >
                {name[0].toUpperCase() + name.slice(1)}
              </Button>
            ))}
          </div>
          <p className="hb__card-note">
            {preset ? `Using the ${preset} preset.` : "Pick a preset, or fine-tune it under Advanced settings."}
          </p>
          <div className="hb__row-actions">
            <Button variant="ghost" size="custom" type="button" className="hb__mini" aria-expanded={profiling}
              disabled={running} onClick={() => setProfiling(!profiling)}>
              Match my typing
            </Button>
            <Button variant="ghost" size="custom" type="button" className="hb__mini" aria-expanded={advanced}
              onClick={() => setAdvanced(!advanced)}>
              {advanced ? "Hide advanced settings" : "Advanced settings"}
            </Button>
          </div>
          {profiling && <TyperProfile onApply={update} />}
          {advanced && (
          <div className="hb__rows">
            <Heading>Speed and rhythm</Heading>
            <Line label="Pace" note="Words a minute, at five characters to the word.">
              <input
                className="hb__range"
                type="range"
                min={20}
                max={200}
                step={5}
                value={draft.wpm}
                disabled={running || draft.deadlineSecs !== null}
                aria-label="Pace in words a minute"
                onChange={(event) => update({ wpm: Number(event.target.value) })}
              />
              <span className="hb__readout">{draft.wpm} wpm</span>
            </Line>

            <Line
              label="Pace fluctuation"

            >
              <input
                className="hb__range"
                type="range"
                min={0}
                max={50}
                step={1}
                value={Math.round(draft.paceVariation * 100)}
                disabled={running || draft.deadlineSecs !== null}
                aria-label="Pace fluctuation"
                onChange={(event) =>
                  update({ paceVariation: Number(event.target.value) / 100 })
                }
              />
              <span className="hb__readout">{Math.round(draft.paceVariation * 100)}%</span>
            </Line>

            <Line label="Letter pairs" note="Common pairs come out quicker, awkward reaches slower.">
              <input className="hb__range" type="range" min={0} max={100} step={5}
                value={Math.round(draft.pairTiming * 100)} disabled={running || draft.deadlineSecs !== null} aria-label="Letter pairs"
                onChange={(event) => update({ pairTiming: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.pairTiming * 100)}%</span>
            </Line>
            <Line label="Word familiarity" note="Rush common words, slow on long ones and numbers.">
              <input className="hb__range" type="range" min={0} max={100} step={5}
                value={Math.round(draft.wordFamiliarity * 100)} disabled={running || draft.deadlineSecs !== null} aria-label="Word familiarity"
                onChange={(event) => update({ wordFamiliarity: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.wordFamiliarity * 100)}%</span>
            </Line>
            <Line label="Bursts and lulls">
              <input className="hb__range" type="range" min={0} max={100} step={5}
                value={Math.round(draft.burstiness * 100)} disabled={running || draft.deadlineSecs !== null} aria-label="Bursts and lulls"
                onChange={(event) => update({ burstiness: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.burstiness * 100)}%</span>
            </Line>
            <Line label="Fatigue" note="How much it slows over a long text.">
              <input className="hb__range" type="range" min={0} max={50} step={1}
                value={Math.round(draft.fatigue * 100)} disabled={running || draft.deadlineSecs !== null} aria-label="Fatigue"
                onChange={(event) => update({ fatigue: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.fatigue * 100)}%</span>
            </Line>
            <Line label="Comma pause">
              <input className="hb__range" type="range" min={0} max={1500} step={20}
                value={draft.commaPauseMs} disabled={running} aria-label="Comma pause"
                onChange={(event) => update({ commaPauseMs: Number(event.target.value) })} />
              <span className="hb__readout">{draft.commaPauseMs} ms</span>
            </Line>
            <Line label="Paragraph pause">
              <input className="hb__range" type="range" min={0} max={10000} step={100}
                value={draft.paragraphPauseMs} disabled={running} aria-label="Paragraph pause"
                onChange={(event) => update({ paragraphPauseMs: Number(event.target.value) })} />
              <span className="hb__readout">{draft.paragraphPauseMs} ms</span>
            </Line>
            <Heading>Mistakes</Heading>
            <Line
              label="Typo rate"
              note="How many characters are mistyped, then fixed."
            >
              <input
                className="hb__range"
                type="range"
                min={0}
                max={15}
                step={1}
                value={Math.round(draft.typoRate * 100)}
                disabled={running}
                aria-label="Typo rate"
                onChange={(event) => update({ typoRate: Number(event.target.value) / 100 })}
              />
              <span className="hb__readout">{Math.round(draft.typoRate * 100)}%</span>
            </Line>

            <Line
              label="Fix it later"

            >
              <Switch
                checked={draft.typoDefer}
                label="Fix mistakes a few sentences later"
                disabled={running || draft.typoRate === 0}
                onChange={(typoDefer) => update({ typoDefer })}
              />
            </Line>

            <Line label="Nearby key" note="These six weigh the kinds of mistake against each other.">
              <input className="hb__range" type="range" min={0} max={10} step={1}
                value={draft.typoNeighbour} disabled={running || draft.typoRate === 0} aria-label="Nearby key"
                onChange={(event) => update({ typoNeighbour: Number(event.target.value) })} />
              <span className="hb__readout">{draft.typoNeighbour}</span>
            </Line>
            <Line label="Swapped letters">
              <input className="hb__range" type="range" min={0} max={10} step={1}
                value={draft.typoSwap} disabled={running || draft.typoRate === 0} aria-label="Swapped letters"
                onChange={(event) => update({ typoSwap: Number(event.target.value) })} />
              <span className="hb__readout">{draft.typoSwap}</span>
            </Line>
            <Line label="Doubled letter">
              <input className="hb__range" type="range" min={0} max={10} step={1}
                value={draft.typoDouble} disabled={running || draft.typoRate === 0} aria-label="Doubled letter"
                onChange={(event) => update({ typoDouble: Number(event.target.value) })} />
              <span className="hb__readout">{draft.typoDouble}</span>
            </Line>
            <Line label="Missed letter">
              <input className="hb__range" type="range" min={0} max={10} step={1}
                value={draft.typoSkip} disabled={running || draft.typoRate === 0} aria-label="Missed letter"
                onChange={(event) => update({ typoSkip: Number(event.target.value) })} />
              <span className="hb__readout">{draft.typoSkip}</span>
            </Line>
            <Line label="Late Shift">
              <input className="hb__range" type="range" min={0} max={10} step={1}
                value={draft.typoShift} disabled={running || draft.typoRate === 0} aria-label="Late Shift"
                onChange={(event) => update({ typoShift: Number(event.target.value) })} />
              <span className="hb__readout">{draft.typoShift}</span>
            </Line>
            <Line label="Row above or below">
              <input className="hb__range" type="range" min={0} max={10} step={1}
                value={draft.typoRow} disabled={running || draft.typoRate === 0} aria-label="Row above or below"
                onChange={(event) => update({ typoRow: Number(event.target.value) })} />
              <span className="hb__readout">{draft.typoRow}</span>
            </Line>
            <Line label="Noticed late" note="A few more letters go out before the fix.">
              <input className="hb__range" type="range" min={0} max={100} step={5}
                value={Math.round(draft.noticeLate * 100)} disabled={running || draft.typoRate === 0} aria-label="Noticed late"
                onChange={(event) => update({ noticeLate: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.noticeLate * 100)}%</span>
            </Line>
            <Line label="Delete the whole word" note="Ctrl+Backspace for some fixes.">
              <input className="hb__range" type="range" min={0} max={100} step={5}
                value={Math.round(draft.wordDelete * 100)} disabled={running || draft.typoRate === 0} aria-label="Delete the whole word"
                onChange={(event) => update({ wordDelete: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.wordDelete * 100)}%</span>
            </Line>
            <Line label="Second thoughts" note="Types another word first, then changes it. English, from a short built-in list.">
              <input className="hb__range" type="range" min={0} max={30} step={1}
                value={Math.round(draft.secondThoughts * 100)} disabled={running} aria-label="Second thoughts"
                onChange={(event) => update({ secondThoughts: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.secondThoughts * 100)}%</span>
            </Line>
            <Heading>Pauses and timing</Heading>
            <Line
              label="Thinking pauses"

            >
              <Switch
                checked={draft.thinkPauses}
                label="Thinking pauses"
                disabled={running}
                onChange={(thinkPauses) => update({ thinkPauses })}
              />
              <input
                className="hb__range"
                type="range"
                min={0.5}
                max={8}
                step={0.5}
                value={draft.thinkMaxSecs}
                disabled={running || !draft.thinkPauses}
                aria-label="Longest thinking pause"
                onChange={(event) => update({ thinkMaxSecs: Number(event.target.value) })}
              />
              <span className="hb__readout">{draft.thinkMaxSecs.toFixed(1)} s</span>
            </Line>

            <Line
              label="After each sentence"
              note="A stop after every full stop."
            >
              <Switch
                checked={draft.thinkAfterSentence}
                label="Pause after each sentence"
                disabled={running || !draft.thinkPauses}
                onChange={(thinkAfterSentence) => update({ thinkAfterSentence })}
              />
            </Line>

            <Line
              label="Inside long sentences"

            >
              <Switch
                checked={draft.thinkInLongSentence}
                label="Pause inside long sentences"
                disabled={running || !draft.thinkPauses}
                onChange={(thinkInLongSentence) => update({ thinkInLongSentence })}
              />
            </Line>

            <Line
              label="Finish by"

            >
              <Switch
                checked={draft.deadlineSecs !== null}
                label="Finish by a deadline"
                onChange={(on) => update({ deadlineSecs: on ? 45 : null })}
              />
              {draft.deadlineSecs !== null && (
                <>
                  <NumberField
                    label="Seconds to finish in"
                    value={draft.deadlineSecs}
                    onValueChange={(deadlineSecs) => update({ deadlineSecs })}
                  />
                  <span className="hb__field-label">seconds</span>
                </>
              )}
            </Line>

            <Line
              label="Countdown"

            >
              <NumberField
                label="Seconds before the first keystroke"
                value={draft.countdownSecs}
                onValueChange={(countdownSecs) => update({ countdownSecs })}
              />
              <span className="hb__field-label">seconds</span>
            </Line>
            <Heading>Key presses</Heading>
            <Line label="Real key presses" note="Uses your keyboard layout, with Shift. Symbols it lacks are sent as text.">
              <Switch checked={draft.realKeys} label="Real key presses" disabled={running}
                onChange={(realKeys) => update({ realKeys })} />
            </Line>
            <Line label="Key hold">
              <input className="hb__range" type="range" min={20} max={200} step={5}
                value={draft.holdMs} disabled={running || !draft.realKeys} aria-label="Key hold"
                onChange={(event) => update({ holdMs: Number(event.target.value) })} />
              <span className="hb__readout">{draft.holdMs} ms</span>
            </Line>
            <Line label="Hold variation">
              <input className="hb__range" type="range" min={0} max={100} step={5}
                value={Math.round(draft.holdSpread * 100)} disabled={running || !draft.realKeys} aria-label="Hold variation"
                onChange={(event) => update({ holdSpread: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.holdSpread * 100)}%</span>
            </Line>
            <Line label="Overlapping keys" note="The next key lands before the last is up.">
              <input className="hb__range" type="range" min={0} max={80} step={5}
                value={Math.round(draft.rollover * 100)} disabled={running || !draft.realKeys} aria-label="Overlapping keys"
                onChange={(event) => update({ rollover: Number(event.target.value) / 100 })} />
              <span className="hb__readout">{Math.round(draft.rollover * 100)}%</span>
            </Line>
          </div>
          )}
          {plan?.clamped && (
            <p className="hb__warn">
              That deadline needs more than {pace(plan.cps)}. The typer uses its fastest
              pace, so the run finishes late instead of sending keystrokes in a burst.
            </p>
          )}
        </Card>

        
      </section>

      <aside className="hb__side">
        <Card title="This run" tight>
          <div className="hb__status-row">
            <span className={`hb__pill${running ? " hb__pill--on" : ""}`}>
              {describe(status)}
            </span>
            <span className="hb__field-label">
              {wpm > 0 ? `${wpm} wpm` : plan ? `${plan.cps.toFixed(1)} keys/s` : " "}
            </span>
          </div>
          <div className="hb__meter" aria-hidden="true">
            <i style={{ width: `${percent}%` }} />
          </div>

          <Stat
            value={`${status?.typed ?? 0} / ${status?.total || plan?.chars || 0}`}
            label="Keystrokes"
          />
          <Stat
            value={status ? `${status.elapsedSecs.toFixed(1)} s` : "0.0 s"}
            label="Elapsed"
          />
          <Stat value={plan ? `${plan.cps.toFixed(1)} /s` : "-"} label="Pace asked" />

          <p className="hb__card-note" style={{ marginTop: 8 }}>
            {status?.status === "typing" && status.typed === 0
              ? "Click into the window that should get the text. The run starts when the countdown ends."
              : status?.thinking
                ? "Stopped between words, thinking about the next one."
                : running
                ? "Typing into the window that was in front when the run started."
                : status?.status === "done"
                  ? "The whole draft is out."
                  : status?.status === "unfocused"
                    ? "Stopped because the window in front was not the one the text was meant for."
                    : status?.status === "paused"
                      ? "Paused. Nothing is typed until you resume."
                      : "Nothing has run yet."}
          </p>

          {running && (
            <div className="hb__row-actions">
              <Button variant="ghost" size="custom"
                type="button"
                className="hb__mini"
                onClick={() =>
                  void (paused ? typerResume() : typerPause())
                    .then(setStatus)
                    .catch(() => undefined)
                }
              >
                {paused ? "Resume" : "Pause"}
              </Button>
              <Button variant="ghost" size="custom" type="button" className="hb__mini hb__mini--danger" onClick={stop}>
                Stop
              </Button>
            </div>
          )}
        </Card>

                <Button variant="ghost" size="custom"
          type="button"
          className="hb__mini hb__mini--wide"
          disabled={running}
          onClick={() => update(factory(draft))}
        >
          Reset the typer to its defaults
        </Button>
      </aside>
    </div>
  );
}

function Heading({ children }: { children: string }) {
  return <h3 className="hb__card-title" style={{ margin: "14px 0 2px" }}>{children}</h3>;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="hb__stat">
      <span className="hb__stat-value">{value}</span>
      <span className="hb__stat-label">{label}</span>
    </div>
  );
}
