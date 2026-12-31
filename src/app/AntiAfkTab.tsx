import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { call, type AntiAfkSettings, type View } from "../bridge";
import { Card, Line } from "./AutoClickerTab";
import { Switch } from "./Dialogs";
import { HotkeyField } from "./HotkeyField";
import { NumberField } from "./NumberField";

type Status = { on: boolean; nudges: number };

export function AntiAfkTab({
  view,
  run,
}: {
  view: View;
  run: (command: string, args?: Record<string, unknown>) => Promise<void>;
}) {
  const [status, setStatus] = useState<Status>({ on: false, nudges: 0 });

  useEffect(() => {
    let live = true;
    const read = () =>
      void call<Status>("anti_afk_status")
        .then((next) => live && setStatus(next))
        .catch(() => undefined);
    read();
    const timer = window.setInterval(read, 500);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);

  const flip = () => void call<Status>("set_anti_afk", { on: !status.on }).then(setStatus);

  const settings = view.antiAfk;
  const update = (patch: Partial<AntiAfkSettings>) =>
    void run("save_anti_afk", { settings: { ...settings, ...patch } });

  const number = (label: string, key: keyof AntiAfkSettings, unit: string) => (
    <>
      <NumberField
        label={label}
        value={settings[key] as number}
        onValueChange={(value) => update({ [key]: value })}
      />
      <span className="hb__field-label">{unit}</span>
    </>
  );

  return (
    <div className="hb__split">
      <section className="hb__page">
        <div className="hb__head">
          <div style={{ minWidth: 0 }}>
            <h1 className="hb__title">Anti-AFK</h1>
            <p className="hb__sub">
              Random movement every {settings.minSecs} to{" "}
              {Math.max(settings.minSecs, settings.maxSecs)} seconds
            </p>
          </div>
          <span className="hb__spacer" />
          <span className={`hb__pill${status.on ? " hb__pill--on" : ""}`}>
            <span className={`hb__gear-dot${status.on ? "" : " hb__gear-dot--off"}`} aria-hidden="true" />
            {status.on ? "Running" : view.antiAfkEnabled ? "Idle" : "Off"}
          </span>
        </div>

        <div className="hb__actions">
          <Button type="button" variant={status.on ? "destructive" : "default"}
            disabled={!status.on && !view.antiAfkEnabled}
            onClick={flip}
          >
            {status.on ? "Stop" : "Start"}
          </Button>
          <HotkeyField
            label="Start shortcut"
            value={view.antiAfkHotkey}
            onChange={(hotkey) => void run("save_anti_afk_hotkey", { hotkey })}
          />
        </div>

        {!view.antiAfkEnabled && <p className="hb__warn">Enable Anti-AFK in the Tools menu to start.</p>}

        <p className="hb__card-note">
          {status.on
            ? `Movements made: ${status.nudges}. Press Esc three times to stop.`
            : "It acts on whatever window is in front."}
        </p>

        <Card title="How often">
          <div className="hb__rows">
            <Line label="At least">{number("Shortest wait in seconds", "minSecs", "seconds")}</Line>
            <Line label="At most">{number("Longest wait in seconds", "maxSecs", "seconds")}</Line>
            <Line label="Leave me alone" note="Waits until you have not touched the mouse or keyboard for this long.">
              {number("Quiet time in seconds", "quietSecs", "seconds")}
            </Line>
          </div>
        </Card>

        <Card title="Movement">
          <div className="hb__rows">
            <Line label="Move the mouse" note="A few small moves that come back.">
              <Switch
                checked={settings.moveMouse}
                label="Move the mouse"
                onChange={(moveMouse) => update({ moveMouse })}
              />
              {settings.moveMouse && number("Mouse distance in pixels", "movePixels", "px at most")}
            </Line>
            <Line label="Turn the camera" note="Drags with the right button. Outside a game this can open a right-click menu.">
              <Switch
                checked={settings.turnCamera}
                label="Turn the camera"
                onChange={(turnCamera) => update({ turnCamera })}
              />
              {settings.turnCamera && number("Camera distance in pixels", "cameraPixels", "px at most")}
            </Line>
          </div>
        </Card>

        <Card title="WASD movement">
          <div className="hb__rows">
            <Line label="Walk with WASD" note="Holds random W, A, S or D keys. Outside a game this types letters.">
              <Switch
                checked={settings.walk}
                label="Walk with WASD"
                onChange={(walk) => update({ walk })}
              />
              {settings.walk && number("Longest key hold in milliseconds", "walkMs", "ms at most")}
            </Line>
          </div>
        </Card>
      </section>
    </div>
  );
}
