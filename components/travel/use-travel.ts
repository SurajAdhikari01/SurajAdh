"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flight, fly, layoutFor, nearest, pageAt, type Camera, type Layout, type Path } from "@/lib/camera";
import { prefersStill } from "@/lib/motion";
import type { Mode } from "@/lib/view";
import { createWorldMap, type WorldMap } from "./world-map";

/*
 * Moves the camera over the map. The map lies over the pages and opens, in
 * the shape of parting cloud, onto whichever one the camera is down at.
 */

export type Phase = "rest" | "flying";
type Gate = { at: number; ready: (dt: number) => boolean };

const SURFACES: [string, Mode][] = [
  ["#main-content", "2d"],
  [".cli-site-mode", "cli"],
  [".view-sheet", "3d"],
];

export function useTravel() {
  const [phase, setPhase] = useState<Phase>("rest");
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const map = useRef<WorldMap>(null);
  const plan = useRef<Layout | null>(null);
  const run = useRef<ReturnType<typeof fly> | null>(null);
  const phaseRef = useRef<Phase>("rest");

  const enter = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const measure = useCallback(() => {
    plan.current = layoutFor(window.innerWidth, window.innerHeight);
    return plan.current;
  }, []);

  const warm = useCallback(() => {
    if (!map.current && canvas.current) map.current = createWorldMap(canvas.current);
  }, []);

  /** Whether the map can be flown over now. */
  const ready = useCallback(() => !!map.current?.ready(), []);

  const draw = useCallback((c: Camera) => {
    const l = plan.current;
    if (!l) return;
    const under = nearest(l, c);
    for (const [selector, mode] of SURFACES) {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) continue;
      const p = pageAt(l, c, mode);
      el.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) scale(${p.k.toFixed(5)})`;
      el.style.setProperty("visibility", mode === under ? "visible" : "hidden", "important");
    }
    map.current?.draw(l, c, document.documentElement.classList.contains("dark"));
  }, []);

  /** Lifts the pages onto the map, with one of them filling the window. */
  const begin = useCallback((from: Mode) => {
    warm();
    const l = measure();
    document.documentElement.dataset.travel = "";
    enter("flying");
    draw({ ...l.spot[from], s: 1 });
  }, [draw, enter, measure, warm]);

  /** Puts everything back as it was. */
  const end = useCallback(() => {
    run.current?.stop();
    run.current = null;
    delete document.documentElement.dataset.travel;
    for (const [selector] of SURFACES) {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) continue;
      el.style.transform = "";
      el.style.visibility = "";
    }
    enter("rest");
  }, [enter]);

  const go = useCallback((path: Path, done: () => void, gate?: Gate) => {
    run.current?.stop();
    // Asked for less motion: straight to the end.
    run.current = fly(prefersStill() ? { ms: 1, at: () => path.at(1) } : path, draw, done, gate);
  }, [draw]);

  const flyTo = useCallback((from: Mode, to: Mode, done: () => void, gate?: Gate) => {
    if (plan.current) go(flight(plan.current, from, to), done, gate);
  }, [go]);

  const skip = useCallback(() => run.current?.skip(), []);

  useEffect(() => {
    return () => {
      run.current?.stop();
        delete document.documentElement.dataset.travel;
    };
  }, []);

  return useMemo(
    () => ({ phase, phaseRef, canvas, warm, ready, begin, end, flyTo, skip }),
    [phase, warm, ready, begin, end, flyTo, skip],
  );
}
