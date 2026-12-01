"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { ModeSwitch } from "@/components/mode-switch";
import { TURN_MS, afterPaint, flatCorner, foldAt, prefersStill, pulledThrough, restingCorner, turn, turnedCorner, type Point } from "@/lib/page-fold";
import { setView, turnHome, useView, type Mode } from "@/lib/view";
import type { ExploreProject } from "./world";
import "@/app/explore/explore.css";

/*
 * Keeps the mountain alive between pages. It sits above the routes, as the
 * front sheet of the stack: going back to the 2D site only folds it away and
 * pauses it, so the built scene and the reader's place on the trail are still
 * there on return. From the home page it is also built ahead of time, in idle
 * moments.
 */

// Loaded on demand: just importing the world works out the whole trail.
const ExploreClient = dynamic(() => import("./explore-client").then((m) => m.ExploreClient));

const SETTLE_MS = 1200;

// Phones and metered or low-memory devices build it only when it is asked for.
function canPreload() {
  const n = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (n.connection?.saveData || (n.deviceMemory ?? 8) < 4) return false;
  return !window.matchMedia("(pointer: coarse) and (max-width: 900px)").matches;
}

// Once a page just mounted has drawn itself and stopped holding up frames:
// a few smooth ones in a row, or at most most of a second.
function onceQuiet(cb: () => void) {
  const started = performance.now();
  let last = started;
  let smooth = 0;
  let frame = 0;
  const step = (now: number) => {
    smooth = now - last < 24 ? smooth + 1 : 0;
    last = now;
    if ((smooth >= 3 && now - started > 120) || now - started > 800) cb();
    else frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

export function ExploreHost({ projects }: { projects: ExploreProject[] }) {
  const router = useRouter();
  const pathname = usePathname().replace(/(.)\/$/, "$1");
  const onExplore = pathname === "/explore";
  const onHome = pathname === "/";
  const { cli, target, terminal } = useView();
  const [mounted, setMounted] = useState(onExplore);
  // Where the sheet lies, or was last lying if it is on the move.
  const [open, setOpen] = useState(onExplore);
  const [moving, setMoving] = useState<"in" | "out" | null>(null);
  // Until it is first laid out, all of it shows or none does.
  const [firstClip] = useState(onExplore ? undefined : { clipPath: "polygon(0 0, 0 0, 0 0)" });
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const corner = useRef<Point | null>(null);
  const cancel = useRef(() => {});
  const openRef = useRef(open);
  // A turn is being driven from here, by a pull or the switch: the change of
  // route that comes with it needs no turn of its own.
  const driven = useRef(false);
  const held = useRef<{ start: Point; last: Point } | null>(null);

  const mode: Mode = onExplore ? "3d" : cli ? "cli" : "2d";
  // On the 2D page it also shows through the turned-up corner.
  const shown = mode !== "cli" || open || moving !== null;

  const lay = useCallback((point: Point) => {
    corner.current = point;
    const fold = foldAt(point, openRef.current);
    if (front.current) front.current.style.clipPath = fold.sheet;
    if (back.current) back.current.style.clipPath = fold.flap;
  }, []);

  const settle = useCallback((isOpen: boolean) => {
    cancel.current();
    driven.current = false;
    const turned = openRef.current !== isOpen;
    openRef.current = isOpen;
    if (turned) {
      // The other page's corner curls up once this one has been turned.
      lay(flatCorner(isOpen));
      cancel.current = afterPaint(() => lay(restingCorner(isOpen)));
    } else lay(restingCorner(isOpen));
    setOpen(isOpen);
    setMoving(null);
    setView({ target: null });
  }, [lay]);

  // Turns the page right over, or lays it back down, from wherever it is.
  const carry = useCallback((isOpen: boolean, done: () => void) => {
    cancel.current();
    if (prefersStill()) return done();
    const from = openRef.current;
    setMoving(from ? "out" : "in");
    cancel.current = turn(
      corner.current ?? restingCorner(from),
      isOpen === from ? restingCorner(from) : turnedCorner(from),
      isOpen === from ? TURN_MS / 2 : TURN_MS,
      lay,
      done,
    );
  }, [lay]);

  // Open it over the page below, and only then change route.
  const carryIn = () => {
    driven.current = true;
    setView({ target: "3d" });
    carry(true, () => {
      // Held there, and busy, until the route arrives.
      if (pathRef.current === "/explore") settle(true);
      else router.push("/explore");
    });
  };

  const pathRef = useRef(pathname);
  useLayoutEffect(() => {
    const from = pathRef.current;
    pathRef.current = pathname;
    if (from === pathname) return;
    if (onExplore) {
      setMounted(true);
      settle(true);
    } else if (!onHome) settle(false);
    else if (from === "/explore" && openRef.current && !driven.current) {
      // The home page is under the sheet now: give it a moment to draw
      // itself, then fold the sheet off it.
      setMoving("out");
      cancel.current = onceQuiet(() => carry(false, () => settle(false)));
    }
  }, [pathname, onExplore, onHome, carry, settle]);

  useLayoutEffect(() => {
    lay(restingCorner(openRef.current));
    const onResize = () => { if (!driven.current) lay(restingCorner(openRef.current)); };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancel.current();
    };
  }, [lay]);
  useEffect(() => setView({ landed: true }), []);

  // Have the next page's code in hand, so no turn waits on the network.
  useEffect(() => {
    if (onHome) router.prefetch("/explore");
    if (onExplore) router.prefetch("/");
  }, [router, onHome, onExplore]);

  const select = (next: Mode) => {
    if (next === (target ?? mode)) return;
    if (mode !== "3d" && next !== "3d") {
      if (target !== "3d") turnHome(next);
      return;
    }
    // One sheet at a time.
    if (target) return;
    if (next === "3d") return carryIn();
    setView({ target: next });
    router.push(next === "cli" ? "/#cli" : "/", { scroll: false });
  };

  const release = (at: Point) => {
    const grip = held.current;
    if (!grip) return;
    held.current = null;
    const through = pulledThrough(open, grip.start, at);
    const toOpen = through ? !open : open;
    if (toOpen) return carryIn();
    setView({ target: "2d" });
    carry(false, () => settle(false));
  };

  const reach = (next: Mode) => {
    if (next === "3d" && onHome && canPreload()) setMounted(true);
  };

  useEffect(() => {
    // Last in line: the site first, then the terminal, then this.
    if (mounted || !onHome || !terminal || !canPreload()) return;
    const timer = window.setTimeout(() => setMounted(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [mounted, onHome, terminal]);

  const handle = mode === "3d" || open ? "ear" : mode === "2d" ? "tip" : null;
  const resting = moving === null;
  return (
    <>
      <div ref={front} className={`view-sheet${shown && (onHome || onExplore || moving) ? " is-shown" : ""}${resting ? " is-corner-preview" : ""}`} inert={!onExplore} style={firstClip}>
        {/* Folding away it holds its last frame, so the page below gets the GPU. */}
        {mounted && <ExploreClient projects={projects} shown={onExplore || moving === "in"} active={onExplore} />}
      </div>
      <div
        ref={back}
        className={`page-fold-back over-sheet${open ? " is-scene" : " from-bottom"}${resting ? " is-corner-preview" : ""}${(onHome || onExplore) && (handle || !resting) ? "" : " is-gone"}`}
        // Nothing of it shows until it is first laid out.
        style={{ clipPath: "polygon(0 0, 0 0, 0 0)" }}
        aria-hidden="true"
      ><span /></div>
      {(onHome || onExplore) && handle && (
        <button
          type="button"
          className={`sheet-handle is-${handle}`}
          aria-label={handle === "ear" ? "Fold the 3D climb away to the 2D site" : "Fold the 3D climb out over the site"}
          title={handle === "ear" ? "Pull or click for the 2D site" : "Pull or click for the 3D climb"}
          onClick={(event) => { if (event.detail === 0) select(handle === "ear" ? "2d" : "3d"); }}
          onPointerEnter={() => {
            if (handle === "tip") reach("3d");
            if (resting && !target) lay(restingCorner(open, 78));
          }}
          onPointerLeave={() => { if (resting && !target) lay(restingCorner(open)); }}
          onPointerDown={(event) => {
            if (target || !resting) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            const point = { x: event.clientX, y: event.clientY };
            held.current = { start: point, last: point };
            driven.current = true;
            // Busy, but not yet headed anywhere else.
            setView({ target: mode });
            setMoving(open ? "out" : "in");
            // The site has to be there for the sheet to be lifted off it.
            if (open) router.push("/", { scroll: false });
            lay(point);
          }}
          onPointerMove={(event) => {
            if (!held.current) return;
            held.current.last = { x: event.clientX, y: event.clientY };
            lay(held.current.last);
          }}
          onPointerUp={(event) => release({ x: event.clientX, y: event.clientY })}
          onPointerCancel={() => { if (held.current) release(held.current.last); }}
          onLostPointerCapture={() => { if (held.current) release(held.current.last); }}
          onDragStart={(event) => event.preventDefault()}
        />
      )}
      {(onHome || onExplore) && <ModeSwitch value={target ?? mode} onSelect={select} onReach={reach} />}
    </>
  );
}
