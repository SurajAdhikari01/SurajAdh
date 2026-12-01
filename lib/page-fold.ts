/*
 * Two pages stacked, and the sheet between them turned by a corner. While the
 * front page lies open, its own top right corner is dog-eared, and turning it
 * uncovers the page behind. While it is away, the page behind is dog-eared at
 * the bottom left instead, and turning that one uncovers the front page.
 */

export type Point = { x: number; y: number };
/** `sheet` is what shows of the front page; `flap` the underside turned up. */
export type Fold = { sheet: string; flap: string };

export const TURN_MS = 1000;

function clipPolygon(points: Point[], a: number, b: number, c: number, keepLess: boolean) {
  const inside = (point: Point) => keepLess ? a * point.x + b * point.y <= c : a * point.x + b * point.y >= c;
  const output: Point[] = [];
  points.forEach((current, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    const currentInside = inside(current);
    const previousInside = inside(previous);
    if (currentInside !== previousInside) {
      const dx = current.x - previous.x;
      const dy = current.y - previous.y;
      const divisor = a * dx + b * dy;
      const t = divisor ? (c - a * previous.x - b * previous.y) / divisor : 0;
      output.push({ x: previous.x + t * dx, y: previous.y + t * dy });
    }
    if (currentInside) output.push(current);
  });
  return output;
}

function polygonCss(points: Point[]) {
  if (points.length < 3) return "polygon(0 0, 0 0, 0 0)";
  return `polygon(${points.map(({ x, y }) => `${x.toFixed(2)}px ${y.toFixed(2)}px`).join(", ")})`;
}

/** The fold with the dog-eared corner carried to `pointer`. */
export function foldAt(pointer: Point, open: boolean): Fold {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const corner = open ? { x: width, y: 0 } : { x: 0, y: height };
  const point = open
    ? { x: Math.min(width - 1, pointer.x), y: Math.max(1, pointer.y) }
    : { x: Math.max(1, pointer.x), y: Math.min(height - 1, pointer.y) };
  const a = corner.x - point.x;
  const b = corner.y - point.y;
  const c = (corner.x ** 2 + corner.y ** 2 - point.x ** 2 - point.y ** 2) / 2;
  const rectangle = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const flat = clipPolygon(rectangle, a, b, c, true);
  const lifted = clipPolygon(rectangle, a, b, c, false);
  const denominator = a * a + b * b || 1;
  const flap = lifted.map((vertex) => {
    const distance = (a * vertex.x + b * vertex.y - c) / denominator;
    return { x: vertex.x - 2 * a * distance, y: vertex.y - 2 * b * distance };
  });
  return { sheet: polygonCss(open ? flat : lifted), flap: polygonCss(flap) };
}

const DOG_EAR = 34;
const carried = (open: boolean, by: number): Point =>
  open ? { x: window.innerWidth - by, y: by } : { x: by, y: window.innerHeight - by };
/** Where the corner rests, dog-eared. */
export const restingCorner = (open: boolean, extra = 0) => carried(open, DOG_EAR + extra);
/** The corner just before it is dog-eared. */
export const flatCorner = (open: boolean) => carried(open, 1);
/** Where the corner is once the page has been turned right over. */
export const turnedCorner = (open: boolean) => carried(open, window.innerWidth + window.innerHeight + 40);

/** Whether a pull from a resting corner went far enough to carry through. */
export function pulledThrough(open: boolean, from: Point, to: Point) {
  const moved = Math.hypot(to.x - from.x, to.y - from.y);
  const out = Math.hypot(open ? window.innerWidth - to.x : to.x, open ? to.y : window.innerHeight - to.y);
  return moved < 8 || out > Math.max(56, Math.min(window.innerWidth, window.innerHeight) * .07);
}

/** Calls back once what was just laid out has been painted. */
export function afterPaint(cb: () => void) {
  let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(cb); });
  return () => cancelAnimationFrame(frame);
}

/** Carries the corner from one point to another. Returns a cancel. */
export function turn(from: Point, to: Point, duration: number, draw: (point: Point) => void, done: () => void) {
  const started = performance.now();
  let frame = 0;
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - started) / duration));
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    draw({ x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased });
    if (t < 1) frame = requestAnimationFrame(step);
    else done();
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
