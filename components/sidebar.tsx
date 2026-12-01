"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import dynamic from "next/dynamic";
import type { TerminalProject } from "@/components/portfolio-terminal";
import { TURN_MS, afterPaint, flatCorner, foldAt, prefersStill, pulledThrough, restingCorner, turn, turnedCorner, type Fold, type Point } from "@/lib/page-fold";
import { getView, onHomeTurn, setView } from "@/lib/view";

const loadTerminal = () => import("@/components/portfolio-terminal").then((m) => m.PortfolioTerminal);
const PortfolioTerminal = dynamic(loadTerminal, { ssr: false });

const navItems = [
  { label: "Home", href: "#home" },
  { label: "About", href: "#about" },
  { label: "Work", href: "#work" },
  { label: "Contact", href: "#contact" },
];

export function Sidebar({ projects }: { projects: TerminalProject[] }) {
  const [isDark, setIsDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("home");
  const [cliMode, setCliMode] = useState(false);
  // The site is a sheet over the terminal, always folded somewhere between
  // its dog-ear and turned right over. `turning` is while it is on the move.
  const [fold, setFold] = useState<Fold | null>(null);
  const [turning, setTurning] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const cornerRef = useRef<Point | null>(null);
  const cancelTurnRef = useRef(() => {});
  const pointerStartRef = useRef<Point | null>(null);
  const lastPointerRef = useRef<Point | null>(null);
  const [showHint, setShowHint] = useState(false);
  const pulledRef = useRef(false);
  const cancelHintRef = useRef<(() => void) | null>(null);

  // Once someone has pulled the corner, stop hinting at it, immediately and
  // for good: hide the note and cancel any nudges still queued.
  const markPulled = () => {
    pulledRef.current = true;
    cancelHintRef.current?.();
    setShowHint(false);
    try { localStorage.setItem("suraj-pulled", "1"); } catch { /* Optional. */ }
  };

  // With the site lying open its top right corner is folded; in the terminal
  // it is the terminal's bottom left, with the site showing underneath.
  const placeCorner = (point: Point, open = !cliMode) => {
    cornerRef.current = point;
    setFold(foldAt(point, open));
  };

  const setMode = (nextCliMode: boolean) => {
    if (nextCliMode) {
      markPulled();
      setTerminal(true);
    }
    setMenuOpen(false);
    setTurning(false);
    placeCorner(flatCorner(!nextCliMode), !nextCliMode);
    setCliMode(nextCliMode);
    setView({ cli: nextCliMode, ...(getView().target === "3d" ? {} : { target: null }) });
    if (!nextCliMode) setIsDark(document.documentElement.classList.contains("dark"));
    // The address keeps the mode, so reload, Back and links land on it.
    const { hash, pathname, search } = window.location;
    if (nextCliMode !== (hash === "#cli")) {
      window.history.replaceState(window.history.state, "", nextCliMode ? "#cli" : pathname + search);
    }
  };

  // Turns the page the rest of the way to a mode, from wherever it is.
  const turnTo = (nextCliMode: boolean) => {
    cancelTurnRef.current();
    markPulled();
    setMenuOpen(false);
    if (prefersStill()) return setMode(nextCliMode);
    if (nextCliMode) setTerminal(true);
    setView({ target: nextCliMode ? "cli" : "2d" });
    setTurning(true);
    cancelTurnRef.current = turn(
      cornerRef.current ?? restingCorner(!cliMode),
      // Turned right over, or laid back down.
      nextCliMode === cliMode ? restingCorner(!cliMode) : turnedCorner(!cliMode),
      nextCliMode === cliMode ? TURN_MS / 2 : TURN_MS,
      (point) => placeCorner(point),
      () => (nextCliMode === cliMode ? rest() : setMode(nextCliMode)),
    );
  };
  const rest = () => {
    setTurning(false);
    setView({ target: null });
  };
  const turnToRef = useRef(turnTo);
  turnToRef.current = turnTo;

  // Coming back to /#cli from the climb opens the terminal before the page
  // paints. A fresh load always rests on the site.
  useLayoutEffect(() => {
    const openFromHash = () => { if (window.location.hash === "#cli") setMode(true); };
    setView({ cli: false });
    if (getView().landed) openFromHash();
    else setMode(false);
    const release = onHomeTurn((mode) => turnToRef.current(mode === "cli"));
    window.addEventListener("hashchange", openFromHash);
    return () => {
      release();
      window.removeEventListener("hashchange", openFromHash);
    };
    // setMode only uses refs and state setters.
  }, []);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("suraj-theme"); } catch { /* Optional preference. */ }
    const dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    setIsDark(dark);
    document.documentElement.classList.toggle("dark", dark);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (getView().target !== "3d") turnToRef.current(!cliMode);
      }
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cliMode]);

  useEffect(() => {
    const sections = navItems
      .map(({ href }) => document.querySelector<HTMLElement>(href))
      .filter((section): section is HTMLElement => Boolean(section));
    const scrollRoot = document.querySelector<HTMLElement>(".site-main");
    if (!scrollRoot || !sections.length) return;

    let frame = 0;
    const updateActiveSection = () => {
      frame = 0;
      const marker = window.innerHeight * .35;
      let current = sections[0].id;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= marker) current = section.id;
      }
      setActiveSection(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    scrollRoot.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      scrollRoot.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => () => cancelTurnRef.current(), []);

  // Once the site has loaded and settled, the terminal; the climb follows it.
  useEffect(() => {
    let timer = 0;
    const settle = () => {
      timer = window.setTimeout(() => {
        setTerminal(true);
        void loadTerminal().then(() => setView({ terminal: true }));
      }, 900);
    };
    if (document.readyState === "complete") settle();
    else window.addEventListener("load", settle, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("load", settle);
    };
  }, []);

  useLayoutEffect(() => {
    const surfaces = [document.querySelector<HTMLElement>("#main-content"), document.querySelector<HTMLElement>(".gui-chrome-layer")];
    surfaces.forEach((surface) => {
      if (!surface || !fold) return;
      surface.style.clipPath = fold.sheet;
      surface.classList.toggle("is-page-turning", turning);
      surface.classList.toggle("is-corner-preview", !turning);
      surface.inert = cliMode;
    });
  }, [fold, turning, cliMode]);

  useEffect(() => {
    // This page's corner curls up once the other has been turned.
    const cancel = afterPaint(() => { if (!pointerStartRef.current) placeCorner(restingCorner(!cliMode)); });
    const onResize = () => { if (!pointerStartRef.current) placeCorner(restingCorner(!cliMode)); };
    window.addEventListener("resize", onResize);
    return () => {
      cancel();
      window.removeEventListener("resize", onResize);
    };
  }, [cliMode]);

  // The note beside the corner shows on every visit while the page is at the
  // top, until the corner is pulled. The peel nudges are for first visits only.
  useEffect(() => {
    if (cliMode || pulledRef.current) return;
    let seen = false;
    try { seen = !!localStorage.getItem("suraj-pulled"); } catch { /* Treat as new. */ }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scrollRoot = document.querySelector<HTMLElement>(".site-main");
    const atTop = () => (scrollRoot?.scrollTop ?? 0) < 60;
    const timers: number[] = [];
    cancelHintRef.current = () => timers.forEach((id) => window.clearTimeout(id));
    const unpeek = () => { if (!pulledRef.current) placeCorner(restingCorner(true)); };
    const nudge = () => {
      if (seen || pulledRef.current || pointerStartRef.current || !atTop() || reduce) return;
      placeCorner(restingCorner(true, 56));
      timers.push(window.setTimeout(unpeek, 700));
    };
    timers.push(window.setTimeout(() => { if (!pulledRef.current) setShowHint(atTop()); }, 1200));
    timers.push(window.setTimeout(nudge, 2200));
    timers.push(window.setTimeout(nudge, 7200));
    timers.push(window.setTimeout(nudge, 13200));
    const onScroll = () => setShowHint(!pulledRef.current && atTop());
    scrollRoot?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      cancelHintRef.current = null;
      scrollRoot?.removeEventListener("scroll", onScroll);
      setShowHint(false);
    };
  }, [cliMode]);

  // A pull commits once it clears a small distance from the corner, however
  // the gesture ends: release, cancel or lost capture. Browsers can cancel a
  // real mouse drag (native drag or selection), which used to snap it back.
  const releaseFold = (current: Point) => {
    const start = pointerStartRef.current;
    if (!start) return;
    pointerStartRef.current = null;
    lastPointerRef.current = null;
    const completes = pulledThrough(!cliMode, start, current);
    turnTo(completes ? !cliMode : cliMode);
  };

  useEffect(() => {
    if (!cliMode) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [cliMode]);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("suraj-theme", next ? "dark" : "light"); } catch { /* Keep in-session state. */ }
  };


  return (
    <>
      <motion.button
        type="button"
        className={`mode-corner-pull${cliMode ? " is-cli" : ""}`}
        onClick={(event) => { if (event.detail === 0) turnTo(!cliMode); }}
        aria-label={cliMode ? "Fold the 2D site back over the terminal" : "Fold the page away to the terminal"}
        title={cliMode ? "Pull or click for the 2D site" : "Pull or click for the terminal"}
        onPointerEnter={() => {
          setShowHint(false);
          setTerminal(true);
          if (!turning) placeCorner(restingCorner(!cliMode, 78));
        }}
        onPointerLeave={() => {
          if (!turning) placeCorner(restingCorner(!cliMode));
        }}
        onPointerDown={(event) => {
          markPulled();
          cancelTurnRef.current();
          event.currentTarget.setPointerCapture(event.pointerId);
          pointerStartRef.current = { x: event.clientX, y: event.clientY };
          lastPointerRef.current = pointerStartRef.current;
          setMenuOpen(false);
          setTurning(true);
          placeCorner(pointerStartRef.current);
        }}
        onPointerMove={(event) => {
          if (!pointerStartRef.current) return;
          const current = { x: event.clientX, y: event.clientY };
          lastPointerRef.current = current;
          placeCorner(current);
        }}
        onPointerUp={(event) => {
          releaseFold({ x: event.clientX, y: event.clientY });
        }}
        onPointerCancel={() => {
          if (pointerStartRef.current) releaseFold(lastPointerRef.current ?? pointerStartRef.current);
        }}
        onLostPointerCapture={() => {
          if (pointerStartRef.current) releaseFold(lastPointerRef.current ?? pointerStartRef.current);
        }}
        onDragStart={(event) => event.preventDefault()}
      >
        <span className="fold-hit-area" aria-hidden="true" />
      </motion.button>

      <AnimatePresence>
        {showHint && !cliMode && !menuOpen && (
          <motion.p
            className="pull-hint"
            aria-hidden="true"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: .5, ease: [0.22, 1, 0.36, 1] }}
          >
            <svg viewBox="0 0 60 44" aria-hidden="true">
              <path d="M4 40 C 22 38, 40 30, 50 8" />
              <path d="M42 11 L 50 7 L 53 16" />
            </svg>
            Pull for the terminal
          </motion.p>
        )}
      </AnimatePresence>

      {fold && (
        <div className={`page-fold-back${cliMode ? " from-bottom" : ""}${turning ? "" : " is-corner-preview"}`} style={{ clipPath: fold.flap }} aria-hidden="true"><span /></div>
      )}

      <div className="gui-chrome-layer">
          <div className="site-controls">
            <button type="button" className="control-button theme-control" onClick={toggleTheme} aria-label={isDark ? "Use light theme" : "Use dark theme"}>
              {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            </button>
            <button type="button" className="control-button menu-control" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="site-menu">
              <span className="menu-control-label">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={menuOpen ? "close" : "menu"}
                    initial={{ opacity: 0, y: menuOpen ? 8 : -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: menuOpen ? -8 : 8 }}
                    transition={{ duration: .18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {menuOpen ? "Close" : "Menu"}
                  </motion.span>
                </AnimatePresence>
              </span>
              <i className="menu-symbol" aria-hidden="true"><b /><b /></i>
            </button>
          </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.button
            type="button"
            className="menu-page-dimmer"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: .28 }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {menuOpen && (
          <motion.nav
            id="site-menu"
            className="site-menu-panel"
            aria-label="Primary navigation"
            initial={{ opacity: 0, y: -14, scale: .96, clipPath: "inset(0 0 100% 0 round 1.35rem)" }}
            animate={{ opacity: 1, y: 0, scale: 1, clipPath: "inset(0 0 0% 0 round 1.35rem)" }}
            exit={{ opacity: 0, y: -10, scale: .97, clipPath: "inset(0 0 100% 0 round 1.35rem)" }}
            transition={{ duration: .4, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.div
              className="menu-link-panel"
              initial="hidden"
              animate="visible"
              exit="hidden"
              variants={{
                hidden: { transition: { staggerChildren: .035, staggerDirection: -1 } },
                visible: { transition: { delayChildren: .1, staggerChildren: .06 } },
              }}
            >
              {navItems.map((item) => {
                const isActive = activeSection === item.href.slice(1);
                return (
                  <motion.a
                    key={item.href}
                    href={item.href}
                    className={isActive ? "is-active" : undefined}
                    aria-current={isActive ? "location" : undefined}
                    variants={{
                      hidden: { opacity: 0, y: -9 },
                      visible: { opacity: 1, y: 0, transition: { duration: .28, ease: [0.22, 1, 0.36, 1] } },
                    }}
                    onClick={() => {
                      setActiveSection(item.href.slice(1));
                      setMenuOpen(false);
                    }}
                  >
                    {item.label}<i aria-hidden="true" />
                  </motion.a>
                );
              })}
            </motion.div>
          </motion.nav>
        )}
      </AnimatePresence>

      {fold && (
        <section className="cli-site-mode" aria-label="Terminal" inert={!cliMode}>
          {terminal && <PortfolioTerminal projects={projects} autoFocus={cliMode} onExit={() => turnToRef.current(false)} />}
        </section>
      )}
    </>
  );
}
