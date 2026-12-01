export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Calls back once what was just rendered has been painted. */
export function afterPaint(cb: () => void) {
  let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(cb); });
  return () => cancelAnimationFrame(frame);
}
