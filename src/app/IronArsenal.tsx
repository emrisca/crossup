import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { FLYERS } from "./IronFlyers";

/** Gun-arm cursors for the Iron Man theme: their Settings menu and how they fire. */
type Shot = "bullet" | "bolt" | "triple" | "rocket" | "flame" | "laser";

export const GUNS: { id: number; name: string; shot: Shot }[] = [
  { id: 1, name: "Battle Steel", shot: "bullet" },
  { id: 2, name: "War-Worn Rust", shot: "bullet" },
  { id: 3, name: "Hot Rod", shot: "bullet" },
  { id: 4, name: "Stealth", shot: "bolt" },
  { id: 5, name: "Open Fire", shot: "bullet" },
  { id: 6, name: "Rocket Pod", shot: "rocket" },
  { id: 7, name: "Triple Barrel", shot: "triple" },
  { id: 8, name: "Pocket Size", shot: "bullet" },
  { id: 9, name: "Flamethrower", shot: "flame" },
  { id: 10, name: "Laser Cannon", shot: "laser" },
];

const HOT = 6; // muzzle position in every frame
const frameUrl = (id: number, frame: number) => `/themes/guns/c${id}-f${frame}.png`;

// First frame and length of the loop each preview plays.
const LOOPS: Record<number, [number, number]> = { 1: [0, 8], 2: [0, 8], 3: [12, 4], 4: [0, 8], 5: [0, 8], 6: [8, 8] };

function FlyerPreview({ flyer }: { flyer: (typeof FLYERS)[number] }) {
  const sprite = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const [first, count] = LOOPS[flyer.id];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = sprite.current?.animate(
      [
        { backgroundPosition: `${-first * flyer.w}px 0` },
        { backgroundPosition: `${-(first + count) * flyer.w}px 0` },
      ],
      { duration: count * flyer.ms, iterations: Infinity, easing: `steps(${count})` },
    );
    return () => animation?.cancel();
  }, [flyer]);
  const scale = Math.min(1, 92 / flyer.w, 72 / flyer.h);
  return (
    <span aria-hidden style={{ width: 96, height: 76, flex: "none", display: "grid", placeItems: "center", overflow: "hidden" }}>
      <span
        ref={sprite}
        style={{
          width: flyer.w,
          height: flyer.h,
          flex: "none",
          transform: `scale(${scale})`,
          background: `url("/themes/flyer-${flyer.id}.png") ${-LOOPS[flyer.id][0] * flyer.w}px 0 no-repeat`,
          imageRendering: "pixelated",
        }}
      />
    </span>
  );
}

export function IronMenu({
  flyers,
  onFlyer,
  gun,
  onGun,
  Toggle,
}: {
  flyers: number[];
  onFlyer: (id: number) => void;
  gun: number;
  onGun: (id: number) => void;
  Toggle: (props: { checked: boolean; label: string; onChange: () => void }) => React.ReactNode;
}) {
  return (
    <details className="hb__advanced">
      <summary className="hb__row hb__row-name">Iron Man</summary>
      <div className="hb__advanced-content" style={{ display: "flex", flexDirection: "column", gap: 9 }}>
        <span className="hb__row-note">Flyers: turn on as many as you like</span>
        {FLYERS.map((flyer) => (
          <div className="hb__row" key={flyer.id}>
            <FlyerPreview flyer={flyer} />
            <span style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <span className="hb__row-name">{flyer.name}</span>
              <span className="hb__row-note">{flyer.note}</span>
            </span>
            <Toggle checked={flyers.includes(flyer.id)} label={flyer.name} onChange={() => onFlyer(flyer.id)} />
          </div>
        ))}
        <span className="hb__row-note">Cursor: click to shoot, hold to keep firing</span>
        <div role="group" aria-label="Gun-arm cursor" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
          {[{ id: 0, name: "Standard" }, ...GUNS].map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              size="custom"
              className="hb__theme-card"
              aria-pressed={gun === item.id}
              onClick={() => onGun(item.id)}
            >
              <span style={{ height: 64, display: "grid", placeItems: "center" }}>
                {item.id ? (
                  <img src={frameUrl(item.id, 0)} alt="" style={{ width: 64, height: 64, objectFit: "contain", aspectRatio: "1", imageRendering: "pixelated" }} />
                ) : (
                  <span aria-hidden style={{ fontSize: 28 }}>↖</span>
                )}
              </span>
              <span>{item.name}</span>
            </Button>
          ))}
        </div>
      </div>
    </details>
  );
}

/** Swaps the pointer for the chosen gun arm and fires it on click. */
export function IronCursor({ gun }: { gun: number }) {
  useEffect(() => {
    const chosen = GUNS.find((item) => item.id === gun);
    if (!chosen) return;
    const { shot } = chosen;
    for (let frame = 0; frame < 4; frame++) new Image().src = frameUrl(gun, frame);
    const style = document.head.appendChild(document.createElement("style"));
    const show = (frame: number) => {
      style.textContent =
        `[data-theme="ironman"], [data-theme="ironman"] * { cursor: url("${frameUrl(gun, frame)}") ${HOT} ${HOT}, auto !important; }` +
        `[data-theme="ironman"] :is(textarea, input:not([type="checkbox"], [type="range"], [type="radio"])) { cursor: text !important; }`;
    };
    show(0);

    const layer = document.body.appendChild(document.createElement("div"));
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:2147483646";
    const bit = (x: number, y: number, w: number, h: number, css: string) => {
      const element = layer.appendChild(document.createElement("i"));
      element.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}`;
      return element;
    };
    const fly = (element: HTMLElement, frames: Keyframe[], duration: number, delay = 0) => {
      element.animate(frames, { duration, delay, fill: "backwards" }).onfinish = () => element.remove();
    };

    let x = 0;
    let y = 0;
    let held = false;
    let busy = false;
    let stopped = false;
    let beam: HTMLElement | null = null;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const aim = () => {
      if (!beam) return;
      beam.style.left = `${x - 900}px`;
      beam.style.top = `${y - 4}px`;
    };

    const volley = () => {
      const jitter = () => Math.random() * 10 - 5;
      for (const lane of shot === "triple" ? [-9, 0, 9] : [0]) {
        const sx = x + lane * 0.7;
        const sy = y - lane * 0.7;
        const [w, h, css] = {
          bolt: [30, 5, "background:#a8f4ff;box-shadow:0 0 8px 2px #1e9bd0"],
          rocket: [22, 8, "background:linear-gradient(90deg,#be3228 30%,#d6dae0 30%);box-shadow:0 0 0 1px #090a0e"],
          triple: [14, 3, "background:#ffd34d;box-shadow:0 0 0 1px #e2600f"],
          bullet: [18, 4, "background:#ffd34d;box-shadow:0 0 0 1px #e2600f"],
        }[shot as "bolt" | "rocket" | "triple" | "bullet"] as [number, number, string];
        fly(
          bit(sx, sy, w, h, `${css};rotate:45deg`),
          [{ translate: "0 0" }, { translate: `${-230 + jitter()}px ${-230 + jitter()}px`, opacity: 0.2 }],
          shot === "rocket" ? 520 : 240,
        );
        if (shot === "rocket")
          for (let k = 1; k < 7; k++)
            fly(bit(sx - k * 28, sy - k * 28, 8, 8, "background:#9aa0ac;border-radius:2px"), [{ opacity: 0.9, scale: "1" }, { opacity: 0, scale: "2.6" }], 380, k * 60);
      }
      if (shot === "bullet" || shot === "triple")
        fly(
          bit(x + 30, y + 14, 7, 4, "background:#ecbe46;box-shadow:0 0 0 1px #5a3c0c"),
          [{ translate: "0 0", rotate: "0deg" }, { translate: "26px -22px", rotate: "200deg", offset: 0.4 }, { translate: "46px 60px", rotate: "520deg", opacity: 0 }],
          520,
        );
    };

    const flame = () => {
      ["#fff2b0", "#ffd34d", "#ff8a1e", "#e2420f", "#b81c10"].forEach((colour) => {
        const size = 6 + Math.random() * 10;
        const spread = (Math.random() - 0.5) * 90;
        const reach = 120 + Math.random() * 70;
        fly(
          bit(x - size / 2, y - size / 2, size, size, `background:${colour}`),
          [{ translate: "0 0", scale: "0.6", opacity: 1 }, { translate: `${-reach + spread}px ${-reach - spread}px`, scale: "2.4", opacity: 0 }],
          300 + Math.random() * 160,
        );
      });
    };

    async function fire() {
      if (busy) return;
      busy = true;
      if (shot === "flame" || shot === "laser") {
        show(1);
        if (shot === "laser") {
          beam = bit(x - 900, y - 4, 900, 8, "background:#fff;box-shadow:0 0 0 2px #ff465a,0 0 14px 6px #c4103499;transform-origin:100% 50%;rotate:45deg");
          aim();
        }
        const end = performance.now() + 260;
        for (let n = 0; !stopped && (held || performance.now() < end); n++) {
          if (shot === "flame") flame();
          else if (beam) beam.style.scale = `1 ${n % 2 ? 1 : 0.65}`;
          show(n % 2 ? 2 : 1);
          await wait(35);
        }
        beam?.remove();
        beam = null;
      } else {
        do {
          show(1);
          volley();
          await wait(45);
          show(2);
          await wait(45);
          show(3);
          await wait(shot === "rocket" ? 420 : 45);
          show(0);
          await wait(20);
        } while (held && !stopped);
      }
      if (!stopped) show(0);
      busy = false;
    }

    const move = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      aim();
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || document.documentElement.dataset.theme !== "ironman") return;
      move(event);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      held = true;
      void fire();
    };
    const up = () => {
      held = false;
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("blur", up);
    return () => {
      stopped = true;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("blur", up);
      layer.remove();
      style.remove();
    };
  }, [gun]);
  return null;
}
