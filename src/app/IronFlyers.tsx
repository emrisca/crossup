import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/** Pixel flyers for the Iron Man theme. Each has its own sheet and flight path. */
export const FLYERS = [
  { id: 1, name: "Repulsor Patrol", note: "Patrols side to side", w: 46, h: 84, ax: 20, ay: 40, ms: 90 },
  { id: 2, name: "Supersonic Fly-by", note: "Dashes across the window", w: 131, h: 46, ax: 37, ay: 25, ms: 60 },
  { id: 3, name: "Midnight Figure-Eight", note: "Banks through a figure-eight", w: 96, h: 102, ax: 38, ay: 43, ms: 80 },
  { id: 4, name: "Arctic Sentry", note: "Follows the cursor and fires a burst", w: 87, h: 78, ax: 60, ay: 31, ms: 100 },
  { id: 5, name: "Smoke-Trail Orbit", note: "Circles the edge of the window", w: 143, h: 107, ax: 38, ay: 32, ms: 70 },
  { id: 6, name: "Gunmetal Launch", note: "Takes off and lands at the bottom", w: 95, h: 127, ax: 46, ay: 15, ms: 80 },
] as const;

const SCALE = 2;
const BANKS = [0, 25, 50, 75, 100, 125];
const ease = (u: number) => u * u * (3 - 2 * u);

export function IronFlyers({ enabled }: { enabled: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef(enabled);
  active.current = enabled;

  useEffect(() => {
    const element = canvas.current;
    const g = element?.getContext("2d");
    if (!element || !g || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const images = FLYERS.map((flyer) => {
      const image = new Image();
      image.src = `/themes/flyer-${flyer.id}.png`;
      return image;
    });
    let W = 0;
    let H = 0;
    const resize = () => {
      W = element.width = Math.ceil(window.innerWidth / SCALE);
      H = element.height = Math.ceil(window.innerHeight / SCALE);
    };
    let mouse: [number, number] | null = null;
    const move = (event: PointerEvent) => {
      mouse = [event.clientX / SCALE, event.clientY / SCALE];
    };
    const sentry = { x: -60, y: 120, near: 0, fire: -1, cool: 0, right: true };

    // Sheets face left; `flip` mirrors them and `turn` is in exact quarter turns.
    function draw(id: number, first: number, count: number, time: number, x: number, y: number, flip: boolean, turn = 0) {
      const m = FLYERS[id - 1];
      const frame = first + (Math.floor((time * 1000) / m.ms) % count);
      const k = flip ? -1 : 1;
      const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][(turn + 4) % 4];
      g!.setTransform(c * k, s * k, -s, c, Math.round(x), Math.round(y));
      g!.drawImage(images[id - 1], frame * m.w, 0, m.w, m.h, -m.ax, -m.ay, m.w, m.h);
      g!.setTransform(1, 0, 0, 1, 0, 0);
    }

    const motions: Record<number, (t: number, dt: number) => void> = {
      1(t) {
        const u = (t % 14) / 14;
        const back = u >= 0.5;
        const x = 40 + ease((back ? u - 0.5 : u) * 2) * (W - 80);
        draw(1, 0, 8, t, back ? W - x : x, H * 0.55 + Math.sin(t * 1.7) * 7, !back);
      },
      2(t) {
        const period = 5;
        const n = Math.floor(t / period);
        const u = (t - n * period) / 2.4;
        if (u > 1) return;
        const right = n % 2 === 0;
        const x = -110 + u * (W + 220);
        draw(2, 0, 8, t, right ? x : W - x, H * [0.3, 0.68, 0.45, 0.8][n % 4] - u * 14, right);
      },
      3(t) {
        const a = t * 0.7;
        const rx = W * 0.32;
        const ry = H * 0.14;
        const dx = rx * Math.cos(a);
        const dy = 2 * ry * Math.cos(2 * a);
        const heading = (Math.atan2(Math.abs(dx), -dy) * 180) / Math.PI;
        const bank = BANKS.reduce((best, v) => (Math.abs(v - heading) < Math.abs(best - heading) ? v : best));
        draw(3, BANKS.indexOf(bank) * 4, 4, t, W / 2 + rx * Math.sin(a), H * 0.45 + ry * Math.sin(2 * a), dx > 0);
      },
      4(t, dt) {
        const s = sentry;
        const q = mouse ?? [W / 2, H / 2];
        if (s.fire < 0) {
          if (q[0] > s.x + 12) s.right = true;
          if (q[0] < s.x - 12) s.right = false;
        }
        let tx = q[0] + (s.right ? -70 : 70);
        if (tx < 26) tx = q[0] + 70;
        if (tx > W - 26) tx = q[0] - 70;
        const ty = Math.max(54, Math.min(H - 52, q[1] + 9));
        if (s.fire < 0) {
          const k = 1 - Math.exp(-dt * 2.6);
          s.x += (tx - s.x) * k;
          s.y += (ty - s.y) * k;
        }
        s.cool -= dt;
        s.near = Math.hypot(tx - s.x, ty - s.y) < 6 ? s.near + dt : 0;
        if (s.fire < 0 && s.near > 0.25 && s.cool < 0) {
          s.fire = 0;
          s.right = q[0] > s.x;
        }
        if (s.fire >= 0) {
          draw(4, 8, 8, s.fire, s.x, s.y, s.right);
          s.fire += dt;
          if (s.fire >= 0.8) {
            s.fire = -1;
            // Long enough between bursts that it does not fire at every pause.
            s.cool = 4;
          }
        } else draw(4, 0, 8, t, s.x, s.y + Math.sin(t * 2) * 2, s.right);
      },
      5(t) {
        const inset = 30;
        const top = 54;
        const r = 34;
        const w = W - 2 * inset - 2 * r;
        const h = H - top - inset - 2 * r;
        const arc = (Math.PI * r) / 2;
        let s = (t * 105) % (2 * (w + h) + 4 * arc);
        const sides = [
          [w, inset + r, top, 1, 0],
          [h, W - inset, top + r, 0, 1],
          [w, W - inset - r, H - inset, -1, 0],
          [h, inset, H - inset - r, 0, -1],
        ];
        const centres = [
          [W - inset - r, top + r],
          [W - inset - r, H - inset - r],
          [inset + r, H - inset - r],
          [inset + r, top + r],
        ];
        // [first frame, mirrored, quarter turns]
        const straight = [[0, 1, 0], [0, 1, 1], [0, 0, 0], [0, 1, -1]];
        const corner = [[8, 1, 1], [8, 0, -1], [8, 0, 0], [8, 1, 0]];
        for (let i = 0; i < 4; i++) {
          const [length, x, y, dx, dy] = sides[i];
          if (s < length) {
            const [first, flip, turn] = straight[i];
            return draw(5, first, 8, t, x + dx * s, y + dy * s, !!flip, turn);
          }
          s -= length;
          if (s < arc) {
            const u = s / arc;
            const angle = ((-90 + 90 * i + 90 * u) * Math.PI) / 180;
            const [first, flip, turn] = u < 0.25 ? straight[i] : u > 0.75 ? straight[(i + 1) % 4] : corner[i];
            return draw(5, first, 8, t, centres[i][0] + r * Math.cos(angle), centres[i][1] + r * Math.sin(angle), !!flip, turn);
          }
          s -= arc;
        }
      },
      6(t) {
        const ground = H - 4;
        const base = ground - (74 - 15);
        const top = Math.min(H * 0.45, 180);
        let u = t % 9;
        let first = 8;
        let count = 8;
        let y = 0;
        if (u < 1.8) [first, count] = [0, 4];
        else if ((u -= 1.8) < 0.8) [first, count] = [4, 4];
        else if ((u -= 0.8) < 2) y = top * ease(u / 2);
        else if ((u -= 2) < 1.8) y = top + Math.sin((u / 1.8) * Math.PI * 2) * 2;
        else if ((u -= 1.8) < 2.2) y = top * (1 - ease(u / 2.2));
        else [first, count] = [4, 4];
        g!.save();
        g!.beginPath();
        g!.rect(0, 0, W, ground);
        g!.clip();
        draw(6, first, count, t, W * 0.82, base - y, false);
        g!.restore();
      },
    };

    let time = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      time += dt;
      g.clearRect(0, 0, W, H);
      g.imageSmoothingEnabled = false;
      for (const id of active.current) motions[id]?.(time, dt);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { capture: true, passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move, { capture: true });
    };
  }, []);

  return createPortal(
    <canvas
      ref={canvas}
      aria-hidden
      data-iron-flyers
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", pointerEvents: "none", zIndex: 2147483645, imageRendering: "pixelated" }}
    />,
    document.body,
  );
}
