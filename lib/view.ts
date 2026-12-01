import { useSyncExternalStore } from "react";

/*
 * Which view of the portfolio is showing: the terminal, the 2D site or the 3D
 * climb. The home page has the first two, the explore host has the third and
 * all the travelling between them, so what they both need lives here.
 */

export type Mode = "cli" | "2d" | "3d";
type View = {
  cli: boolean;
  /** Where a flight under way is heading. */
  target: Mode | null;
  /** The first page is up: what follows is moving around inside the site. */
  landed: boolean;
  /** The terminal has loaded, so the climb may start to. */
  terminal: boolean;
  /** On the climb, with the home page kept, hidden, underneath. */
  climb: boolean;
};

const initial: View = { cli: false, target: null, landed: false, terminal: false, climb: false };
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

// One component offers to do something, another asks for it.
function line<A extends unknown[]>() {
  let answer: ((...args: A) => void) | null = null;
  return {
    call: (...args: A) => answer?.(...args),
    on: (next: (...args: A) => void) => {
      answer = next;
      return () => { if (answer === next) answer = null; };
    },
  };
}

/** Puts the home page straight into a mode. */
export const home = line<["cli" | "2d"]>();
/** Travels to a view. */
export const travelTo = line<[Mode]>();
/** Opens or closes the menu of the view that is up. */
export const menu = line<[]>();
export const toggleMenu = () => menu.call();
