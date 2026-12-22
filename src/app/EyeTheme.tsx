import { useEffect, useRef, useState } from "react";
import "./eyes.css";
import { Button } from "@/components/ui/button";

/** The Six Eyes theme: a live ASCII eye behind the app, and its Settings menu. */
export const EYES = [
  { id: "original", name: "Six Eyes" },
  { id: "sharingan", name: "Sharingan" },
  { id: "demonic", name: "Demonic" },
  { id: "angelic", name: "Angelic" },
  { id: "snake", name: "Snake" },
  { id: "cat", name: "Cat" },
  { id: "blackout", name: "Blacked Out" },
] as const;

const src = (id: string) => `/themes/eye/eye.html?v=${id}`;

/** Fills the window behind the app. The eye follows the pointer and blinks on click. */
export function EyeBackground({ eye }: { eye: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    document.documentElement.dataset.eye = eye;
    return () => {
      delete document.documentElement.dataset.eye;
    };
  }, [eye]);
  useEffect(() => {
    const forward = (event: MouseEvent) => {
      const view = frame.current?.contentWindow as (Window & typeof globalThis) | null | undefined;
      const sky = view?.document.getElementById("sky");
      if (!view || !sky) return;
      const target = event.type === "mousedown" ? sky : view;
      target.dispatchEvent(
        new view.MouseEvent(event.type, { clientX: event.clientX, clientY: event.clientY, button: event.button }),
      );
    };
    const types = ["mousemove", "mousedown", "mouseup"] as const;
    types.forEach((type) => window.addEventListener(type, forward, true));
    return () => types.forEach((type) => window.removeEventListener(type, forward, true));
  }, []);
  return (
    <iframe
      ref={frame}
      src={src(eye)}
      title=""
      aria-hidden
      tabIndex={-1}
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", border: 0, zIndex: -1, pointerEvents: "none" }}
    />
  );
}

export function EyeMenu({ eye, onEye }: { eye: string; onEye: (id: string) => void }) {
  // Each preview is its own WebGL context, so they only exist while the menu is open.
  const [open, setOpen] = useState(false);
  return (
    <details className="hb__advanced" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="hb__row hb__row-name">Six Eyes</summary>
      <div className="hb__advanced-content">
        <div role="group" aria-label="Eye" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
          {EYES.map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              size="custom"
              className="hb__theme-card"
              aria-pressed={eye === item.id}
              onClick={() => onEye(item.id)}
            >
              <span aria-hidden style={{ display: "block", width: 200, height: 125, overflow: "hidden", margin: "0 auto", background: "#010204" }}>
                {open && (
                  <iframe
                    src={`${src(item.id)}&preview`}
                    title=""
                    tabIndex={-1}
                    style={{ width: 640, height: 400, border: 0, transform: "scale(0.3125)", transformOrigin: "0 0", pointerEvents: "none" }}
                  />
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
