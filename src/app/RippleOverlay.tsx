import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const CELL = 4; // screen pixels per water cell
const DAMPING = 0.975;

/**
 * Water ripples drawn over the whole window. It only paints light and shadow (it cannot bend the
 * interface underneath) and never takes the pointer. The loop sleeps once the water is still.
 */
export function RippleOverlay() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let width = 0;
    let height = 0;
    let current = new Float32Array(0);
    let previous = new Float32Array(0);
    let image: ImageData;
    let frame = 0;
    let last: [number, number] | null = null;

    const resize = () => {
      width = canvas.width = Math.ceil(innerWidth / CELL);
      height = canvas.height = Math.ceil(innerHeight / CELL);
      current = new Float32Array(width * height);
      previous = new Float32Array(width * height);
      image = ctx.createImageData(width, height);
    };

    const render = () => {
      for (let y = 1; y < height - 1; y += 1) {
        for (let i = y * width + 1; i < (y + 1) * width - 1; i += 1) {
          previous[i] =
            ((current[i - 1] + current[i + 1] + current[i - width] + current[i + width]) / 2 -
              previous[i]) * DAMPING;
        }
      }
      [current, previous] = [previous, current];
      let energy = 0;
      const pixels = image.data;
      for (let y = 1; y < height - 1; y += 1) {
        for (let i = y * width + 1; i < (y + 1) * width - 1; i += 1) {
          energy = Math.max(energy, Math.abs(current[i]), Math.abs(previous[i]));
          const slope = current[i - 1] - current[i + 1] + current[i - width] - current[i + width];
          const o = i * 4;
          const lit = slope > 0;
          pixels[o] = lit ? 200 : 0;
          pixels[o + 1] = lit ? 245 : 10;
          pixels[o + 2] = lit ? 255 : 30;
          pixels[o + 3] = Math.min(150, Math.abs(slope) * 110);
        }
      }
      if (energy < 0.02) {
        current.fill(0);
        previous.fill(0);
        ctx.clearRect(0, 0, width, height);
        frame = 0;
        return;
      }
      ctx.putImageData(image, 0, 0);
      frame = requestAnimationFrame(render);
    };

    const drop = (x: number, y: number, radius: number, power: number) => {
      const cx = Math.floor(x / CELL);
      const cy = Math.floor(y / CELL);
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const px = cx + dx;
          const py = cy + dy;
          const d = Math.hypot(dx, dy) / radius;
          if (d <= 1 && px > 0 && py > 0 && px < width - 1 && py < height - 1) {
            current[py * width + px] -= (power * (Math.cos(d * Math.PI) + 1)) / 2;
          }
        }
      }
      if (!frame) frame = requestAnimationFrame(render);
    };

    const move = (event: PointerEvent) => {
      const next: [number, number] = [event.clientX, event.clientY];
      const [x, y] = last ?? next;
      const steps = Math.max(1, Math.floor(Math.hypot(next[0] - x, next[1] - y) / (CELL * 2)));
      for (let step = 1; step <= steps; step += 1) {
        drop(x + ((next[0] - x) * step) / steps, y + ((next[1] - y) * step) / steps, 2,
          event.buttons ? 0.9 : 0.35);
      }
      last = next;
    };
    const press = (event: PointerEvent) => drop(event.clientX, event.clientY, 5, 2.4);
    const leave = () => {
      last = null;
    };

    resize();
    addEventListener("resize", resize);
    addEventListener("pointermove", move, true);
    addEventListener("pointerdown", press, true);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerdown", press, true);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  return createPortal(
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 2147483647,
      }}
    />,
    document.body,
  );
}
