import { useSyncExternalStore } from "react";

/*
 * Which view of the portfolio is showing. The three are a stack of sheets:
 * the 3D climb in front, the 2D site behind it, the terminal at the back.
 * The home page owns the first turn (2D and CLI share its route) and the
 * explore host the second, so what they both need to know lives here.
 */

export type Mode = "cli" | "2d" | "3d";
type View = {
  cli: boolean;
  /** Where a turn under way is heading. */
  target: Mode | null;
  /** The first page is up: what follows is moving around inside the site. */
  landed: boolean;
  /** The terminal has loaded, so the climb may start to. */
  terminal: boolean;
};

const initial: View = { cli: false, target: null, landed: false, terminal: false };
let view = initial;
const listeners = new Set<() => void>();

export function setView(next: Partial<View>) {
  if (Object.entries(next).every(([k, v]) => view[k as keyof View] === v)) return;
  view = { ...view, ...next };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getView = () => view;
export const useView = () => useSyncExternalStore(subscribe, getView, () => initial);

// The home page's own page turn, while that page is up.
type HomeTurn = (mode: "cli" | "2d") => void;
let homeTurn: HomeTurn | null = null;
export const turnHome: HomeTurn = (mode) => homeTurn?.(mode);
export function onHomeTurn(turn: HomeTurn) {
  homeTurn = turn;
  return () => { if (homeTurn === turn) homeTurn = null; };
}
