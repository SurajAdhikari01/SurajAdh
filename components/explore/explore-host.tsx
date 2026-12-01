"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { ModeSwitch } from "@/components/mode-switch";
import { ISLAND, MenuPanel, currentItem, goToItem, itemCount } from "@/components/travel/menu-panel";
import { useTravel } from "@/components/travel/use-travel";
import { afterPaint, prefersStill } from "@/lib/motion";
import { getView, home, menu, setView, travelTo, useView, type Mode } from "@/lib/view";
import type { ExploreProject } from "./world";
import "@/app/explore/explore.css";

/*
 * Sits above the routes. It keeps the mountain alive: going back to the 2D
 * site only hides and pauses it, so the built scene and the reader's place on
 * the trail are still there on return, and from the home page it is built
 * ahead of time, in idle moments. And it runs the travelling between views,
 * which has to outlive the pages it goes between.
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

export function ExploreHost({ projects }: { projects: ExploreProject[] }) {
  const router = useRouter();
  const pathname = usePathname().replace(/(.)\/$/, "$1");
  const onExplore = pathname === "/explore";
  const onHome = pathname === "/";
  const { cli, target, terminal } = useView();
  const travel = useTravel();
  const { phase } = travel;
  const [mounted, setMounted] = useState(onExplore);
  // Where a flight is going, and which item the open menu is on.
  const [bound, setBound] = useState<Mode | null>(null);
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const origin = useRef<Mode>("2d");
  const cancel = useRef(() => {});
  const pathRef = useRef(pathname);

  const mode: Mode = onExplore ? "3d" : cli ? "cli" : "2d";
  const flying = phase !== "rest";

  const settle = useCallback(() => {
    cancel.current();
    travel.end();
    setView({ target: null });
    setBound(null);
  }, [travel]);

  // Sets down on a view: its page is already filling the window.
  const landOn = useCallback((next: Mode) => {
    if (next !== "3d") home.call(next);
    else if (pathRef.current !== "/explore") return router.push("/explore");
    cancel.current();
    cancel.current = afterPaint(settle);
  }, [router, settle]);

  // What a flight waits for, up in the cloud, before it comes down: the home
  // page, mounted and drawn, if that is not where it set off from.
  const gateFor = useCallback((next: Mode, at: number) => {
    let asked = pathRef.current === "/";
    let smooth = 0;
    let waited = 0;
    const fresh = !asked;
    return {
      at,
      ready: (dt: number) => {
        if (next === "3d") return true;
        if (!asked) router.push(next === "cli" ? "/#cli" : "/", { scroll: false });
        asked = true;
        if (pathRef.current !== "/" || !document.querySelector("#main-content")) return false;
        smooth = dt < 24 ? smooth + 1 : 0;
        waited += dt;
        return !fresh || smooth > 3 || waited > 900;
      },
    };
  }, [router]);

  const takeOff = useCallback((from: Mode) => {
    cancel.current();
    origin.current = from;
    travel.begin(from);
  }, [travel]);

  const flyFrom = useCallback((from: Mode, next: Mode) => {
    setView({ target: next });
    setBound(next);
    takeOff(from);
    travel.flyTo(from, next, () => landOn(next), gateFor(next, 0.48));
  }, [gateFor, landOn, takeOff, travel]);

  useLayoutEffect(() => {
    const from = pathRef.current;
    pathRef.current = pathname;
    if (from === pathname) return;
    setMenuAt(null);
    if (onExplore) setMounted(true);
    if (travel.phaseRef.current !== "rest") {
      // Landed on the climb, or left the map for some other page.
      if (!onHome) settle();
    } else if (from === "/explore" && onHome && !prefersStill()) {
      // Back, or a link: the site is there already, so travel to it.
      flyFrom("3d", window.location.hash === "#cli" ? "cli" : "2d");
    } else setView({ target: null });
  }, [pathname, onExplore, onHome, travel, settle, flyFrom]);
  useEffect(() => () => cancel.current(), []);
  useEffect(() => setView({ landed: true }), []);

  // Have the next page's code in hand, so no flight waits on the network.
  useEffect(() => {
    if (onHome) router.prefetch("/explore");
    if (onExplore) router.prefetch("/");
  }, [router, onHome, onExplore]);

  const menuOpen = menuAt !== null && !flying;
  const toggleMenu = () => {
    if (menuOpen || flying || target) return setMenuAt(null);
    // Close goes exactly where this view's Menu button is, so it is measured
    // now, before the page it is on shrinks.
    const page = { cli: ".cli-site-mode", "2d": ".gui-chrome-layer", "3d": ".view-sheet" }[mode];
    const at = document.querySelector(`${page} [data-menu-button]`)?.getBoundingClientRect();
    if (at) {
      const root = document.documentElement.style;
      root.setProperty("--menu-close-top", `${at.top}px`);
      root.setProperty("--menu-close-right", `${window.innerWidth - at.right}px`);
      root.setProperty("--menu-close-width", `${at.width}px`);
      root.setProperty("--menu-close-height", `${at.height}px`);
    }
    setMenuAt(currentItem(mode));
  };

  const select = (next: Mode) => {
    if (menuOpen) {
      // Let the page come back up to full size before it is flown away from.
      setMenuAt(null);
      if (next !== mode) window.setTimeout(() => ask.current.select(next), prefersStill() ? 0 : 420);
      return;
    }
    if (travel.phaseRef.current !== "rest" || target || next === mode) return;
    if (!prefersStill()) return flyFrom(mode, next);
    if (next !== "3d" && mode !== "3d") return home.call(next);
    router.push(next === "3d" ? "/explore" : next === "cli" ? "/#cli" : "/", { scroll: false });
  };

  // The page shrinks, whole, to make the menu room.
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const root = document.documentElement;
    const fit = () => {
      const tall = window.innerWidth < 768;
      // Phones list the items in two columns; wider windows, along one line.
      const top = tall ? 24 + Math.ceil(itemCount(mode) / 2) * 42 + 58 : 182;
      const bottom = tall ? 74 : 30;
      const scale = (window.innerHeight - top - bottom) / window.innerHeight;
      root.style.setProperty("--menu-scale", scale.toFixed(4));
      // The edges of the page as shrunk, which the menu lines up with.
      root.style.setProperty("--menu-inset", `${((window.innerWidth * (1 - scale)) / 2).toFixed(1)}px`);
      root.style.setProperty("--menu-width", `${(window.innerWidth * scale).toFixed(1)}px`);
      root.style.setProperty("--menu-height", `${(window.innerHeight * scale).toFixed(1)}px`);
      root.style.setProperty("--menu-top", `${top}px`);
    };
    fit();
    root.dataset.menu = mode;
    window.addEventListener("resize", fit);
    return () => {
      delete root.dataset.menu;
      window.removeEventListener("resize", fit);
    };
  }, [menuOpen, mode]);

  const ask = useRef({ toggleMenu, select });
  ask.current = { toggleMenu, select };
  useEffect(() => {
    const offs = [menu.on(() => ask.current.toggleMenu()), travelTo.on((next) => ask.current.select(next))];
    return () => offs.forEach((off) => off());
  }, []);

  const reach = (next: Mode) => {
    if (next === "3d" && onHome && canPreload()) setMounted(true);
  };

  const { warm: warmMap } = travel;
  useEffect(() => {
    // The map's shader compiles while nothing is moving.
    if (terminal || onExplore) warmMap();
  }, [terminal, onExplore, warmMap]);

  useEffect(() => {
    // Last in line: the site first, then the terminal, then this.
    if (mounted || !onHome || !terminal || !canPreload()) return;
    const timer = window.setTimeout(() => setMounted(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [mounted, onHome, terminal]);

  return (
    <>
      <div className={`view-sheet${onExplore || flying ? " is-shown" : ""}`} inert={!onExplore || flying || menuOpen}>
        {/* In flight it holds its last frame, so the map gets the GPU. */}
        {mounted && <ExploreClient projects={projects} shown={onExplore && !flying} active={onExplore} />}
      </div>
      <canvas ref={travel.canvas} className="world-map" aria-hidden="true" />
      {phase === "flying" && (
        // Pressing anywhere hurries the rest of the flight along.
        <div className="travel-sky" onPointerDown={travel.skip}>
          {bound && <p className="travel-bound" role="status">{ISLAND[bound]}</p>}
        </div>
      )}
      {(onHome || onExplore) && <div className={`menu-stage is-${mode}${menuOpen ? " is-open" : ""}`} aria-hidden="true" />}
      {menuOpen && (
        <MenuPanel
          mode={mode}
          current={menuAt}
          onPick={(id) => {
            goToItem(mode, id);
            setMenuAt(null);
          }}
          onClose={() => setMenuAt(null)}
        />
      )}
      {(onHome || onExplore) && <ModeSwitch value={target ?? mode} onSelect={select} onReach={reach} overMenu={menuOpen} />}
    </>
  );
}
