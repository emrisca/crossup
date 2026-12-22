import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/** A pixel sword that drifts after the pointer, with fading afterimages. */
const FRAME = 64;
const SCALE = 2;
const GHOSTS = 3;
const GAP = 4; // history steps between afterimages

export function SwordFollower() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = layer.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // The sword itself is last, so it paints over its afterimages.
    const sprites = Array.from(root.children) as HTMLElement[];
    const mouse = { x: 0, y: 0 };
    let pos: { x: number; y: number } | null = null;
    let tilt = 0;
    let last = performance.now();
    let raf = 0;
    const history: { x: number; y: number; tilt: number }[] = [];

    const move = (event: PointerEvent) => {
      mouse.x = event.clientX;
      mouse.y = event.clientY;
      if (!pos) {
        pos = { x: mouse.x, y: mouse.y };
        root.style.opacity = "1";
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const step = Math.min((now - last) / 16.7, 3);
      last = now;
      if (!pos) return;
      // Hover just below and right of the pointer, circling slowly.
      const dx = mouse.x + 14 + Math.cos(now / 320) * 16 - pos.x;
      const dy = mouse.y + 16 + Math.sin(now / 320) * 6 - pos.y;
      const ease = 1 - Math.pow(0.92, step);
      pos.x += dx * ease;
      pos.y += dy * ease;
      // Lean into the direction of travel.
      tilt += (Math.max(-28, Math.min(28, dx * 0.25)) - tilt) * ease;
      history.unshift({ x: pos.x, y: pos.y, tilt });
      history.length = Math.min(history.length, GHOSTS * GAP + 1);

      sprites.forEach((sprite, index) => {
        const age = (GHOSTS - index) * GAP;
        const at = history[Math.min(age, history.length - 1)];
        sprite.style.transform =
          `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) scale(${SCALE}) rotate(${at.tilt}deg)`;
      });
    };

    window.addEventListener("pointermove", move, { capture: true, passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", move, { capture: true });
      cancelAnimationFrame(raf);
    };
  }, []);

  return createPortal(
    <div
      ref={layer}
      aria-hidden
      data-sword-follower
      style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 2147483646, overflow: "hidden", opacity: 0 }}
    >
      {Array.from({ length: GHOSTS + 1 }, (_, index) => (
        <div
          key={index}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: FRAME,
            height: FRAME,
            transformOrigin: "0 0",
            background: `url("/themes/castlevania-sword.svg") 0 0 / auto ${FRAME}px no-repeat`,
            imageRendering: "pixelated",
            opacity: index === GHOSTS ? 1 : 0.1 + index * 0.08,
          }}
        />
      ))}
    </div>,
    document.body,
  );
}
