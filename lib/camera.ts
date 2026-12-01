import type { Mode } from "./view";

/*
 * The map the three views stand on. World units are page pixels: at scale 1
 * over a view's island, that view fills the window exactly. Further up the
 * page is lost in cloud, and only its island is left.
 */

export type Camera = { x: number; y: number; s: number };
/** A flight: where the camera is, `t` of the way through. */
export type Path = { ms: number; at: (t: number) => Camera };

export const MODES: Mode[] = ["cli", "2d", "3d"];

export type Layout = {
  w: number;
  h: number;
  /** Phones stack the islands; wider windows set them side by side. */
  tall: boolean;
  spot: Record<Mode, { x: number; y: number }>;
  /** Island half-size. */
  rx: number;
  ry: number;
  /** The scale that takes in all three islands. */
  wide: number;
};

export function layoutFor(w: number, h: number): Layout {
  const tall = w < 768;
  const step = tall ? { x: 0, y: 1.5 * h } : { x: 1.4 * w, y: 0 };
  const spot = Object.fromEntries(MODES.map((m, i) => [m, { x: (i - 1) * step.x, y: (i - 1) * step.y }])) as Layout["spot"];
  const wide = tall ? Math.min(0.17, 0.82 / 4.4) : 1 / 4.7;
  return {
    w, h, tall, spot,
    rx: tall ? 2.5 * w : 0.64 * w,
    ry: tall ? 0.72 * h : 0.98 * h,
    wide,
  };
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Eases in and out with no corner anywhere, not even in its speed. */
const ease = (v: number) => {
  const t = clamp(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const between = (lo: number, hi: number, s: number) => {
  const t = clamp(Math.log(s / lo) / Math.log(hi / lo));
  return t * t * (3 - 2 * t);
};

/** 0 where the cloud is still whole, 1 where it has cleared off the page. */
export const revealAt = (c: Camera) => between(0.34, 0.97, c.s);

/** The page grows a little as it clears, while the land rushes up around it. */
export function pageAt(l: Layout, c: Camera, mode: Mode) {
  const k = 0.84 + 0.16 * between(0.34, 1, c.s);
  return { x: (l.spot[mode].x - c.x) * c.s, y: (l.spot[mode].y - c.y) * c.s, k };
}

export function nearest(l: Layout, c: Camera): Mode {
  const far = (m: Mode) => Math.hypot(l.spot[m].x - c.x, l.spot[m].y - c.y);
  return MODES.reduce((a, b) => (far(b) < far(a) ? b : a));
}

/** Thin cloud over the land: most of it at the top of a flight. */
export const cloudAt = (c: Camera) => 1 - between(0.075, 0.34, c.s);

/** From one view to another: up, across and down in a single arc. */
export function flight(l: Layout, from: Mode, to: Mode): Path {
  const a = l.spot[from];
  const b = l.spot[to];
  const high = Math.log(l.wide * 0.66);
  return {
    ms: 2300,
    at: (t) => {
      const lift = ease(t / 0.46) * (1 - ease((t - 0.54) / 0.46));
      const pan = ease((t - 0.22) / 0.56);
      return { x: a.x + (b.x - a.x) * pan, y: a.y + (b.y - a.y) * pan, s: Math.exp(high * lift) };
    },
  };
}

/**
 * Flies a path. `gate` holds it at a point until what it is heading for is
 * ready. Returns a way to skip to the end, and to stop.
 */
export function fly(path: Path, draw: (c: Camera) => void, done: () => void, gate?: { at: number; ready: (dt: number) => boolean }) {
  let clock = 0;
  let last = 0;
  let frame = 0;
  let over = false;
  let hurry = false;
  let open = !gate;
  const step = (now: number) => {
    const dt = last ? now - last : 0;
    last = now;
    // A slow frame holds the flight up rather than cutting a piece out of it.
    clock += Math.min(34, dt) * (hurry ? 5 : 1);
    if (gate && !open) {
      if (clock / path.ms >= gate.at) {
        open = gate.ready(dt);
        if (!open) clock = gate.at * path.ms;
      }
    }
    const t = Math.min(1, clock / path.ms);
    draw(path.at(t));
    if (t < 1) frame = requestAnimationFrame(step);
    else if (!over) {
      over = true;
      done();
    }
  };
  frame = requestAnimationFrame(step);
  return { skip: () => { hurry = true; }, stop: () => { over = true; cancelAnimationFrame(frame); } };
}
