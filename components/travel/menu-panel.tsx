"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowUpRight, Moon, Sun, X } from "lucide-react";
import { prefersStill } from "@/lib/motion";
import type { Mode } from "@/lib/view";

/*
 * The menu of the view it is opened in: let down from the top, over a page
 * that steps back to make room. It goes around inside that view; the switch
 * above it is what travels between them.
 */

export const ISLAND: Record<Mode, string> = { cli: "Terminal", "2d": "The site", "3d": "The climb" };

const ITEMS: Record<Mode, { label: string; id: string }[]> = {
  "2d": [
    { label: "Home", id: "home" },
    { label: "About", id: "about" },
    { label: "Work", id: "work" },
    { label: "Contact", id: "contact" },
  ],
  // In the order of the trail's stops.
  "3d": [
    { label: "Valley", id: "0" },
    { label: "Base Camp", id: "1" },
    { label: "Camp I", id: "2" },
    { label: "Camp II", id: "3" },
    { label: "Summit", id: "4" },
  ],
  cli: [
    { label: "About", id: "about" },
    { label: "Skills", id: "skills" },
    { label: "Projects", id: "projects" },
    { label: "Contact", id: "contact" },
    { label: "Help", id: "help" },
  ],
};

export const itemCount = (mode: Mode) => ITEMS[mode].length;

export function currentItem(mode: Mode) {
  if (mode === "3d") return String([...document.querySelectorAll(".xp-rail button")].findIndex((b) => b.classList.contains("is-active")));
  if (mode === "cli") return "";
  const reached = ITEMS["2d"].filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= window.innerHeight * 0.35);
  return reached.pop()?.id ?? "home";
}

// Goes to one, within the view. The page may be scaled back behind the menu.
export function goToItem(mode: Mode, id: string, behavior: ScrollBehavior = "instant") {
  if (mode === "3d") return void window.dispatchEvent(new CustomEvent("explore-chapter", { detail: Number(id) }));
  if (mode === "cli") return void window.dispatchEvent(new CustomEvent("portfolio-command", { detail: id }));
  const main = document.querySelector<HTMLElement>("#main-content");
  const el = document.getElementById(id);
  if (!main || !el) return;
  const frame = main.getBoundingClientRect();
  const scale = frame.height / main.offsetHeight || 1;
  main.scrollTo({ top: main.scrollTop + (el.getBoundingClientRect().top - frame.top) / scale, behavior });
}

type Props = { mode: Mode; current: string; onPick: (id: string) => void; onClose: () => void };

const SCROLLER: Record<Mode, string> = { "2d": "#main-content", "3d": ".xp-scroll", cli: ".tx-screen" };

// How far down the shrunken page is, beside it, in place of its scrollbar.
function ScrollRail({ mode }: { mode: Mode }) {
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(SCROLLER[mode]);
    const thumb = rail.current?.firstElementChild as HTMLElement | null;
    if (!el || !thumb || !rail.current) return;
    const place = () => {
      const shown = el.clientHeight / Math.max(1, el.scrollHeight);
      const room = rail.current?.clientHeight ?? 0;
      const size = Math.max(28, shown * room);
      rail.current!.style.visibility = shown > 0.99 ? "hidden" : "";
      thumb.style.height = `${size}px`;
      thumb.style.transform = `translateY(${(el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)) * (room - size)}px)`;
    };
    place();
    el.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      el.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [mode]);
  return <div ref={rail} className="menu-rail" aria-hidden="true"><i /></div>;
}

export function MenuPanel({ mode, current, onPick, onClose }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  // Pointing at a section of the site brings it up on the page behind; moving
  // off without choosing one puts the page back.
  const was = useRef<number | null>(null);
  const restore = useRef(0);
  const preview = (id: string) => {
    if (mode !== "2d" || !window.matchMedia("(hover: hover)").matches) return;
    window.clearTimeout(restore.current);
    was.current ??= document.querySelector("#main-content")?.scrollTop ?? 0;
    goToItem(mode, id, prefersStill() ? "instant" : "smooth");
  };
  const unpreview = (delay: number) => {
    window.clearTimeout(restore.current);
    const top = was.current;
    if (top === null) return;
    restore.current = window.setTimeout(() => {
      was.current = null;
      document.querySelector("#main-content")?.scrollTo({ top, behavior: delay ? "smooth" : "instant" });
    }, delay);
  };
  const leave = () => {
    unpreview(0);
    onClose();
  };

  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("suraj-theme", next ? "dark" : "light"); } catch { /* Keep in-session state. */ }
  };

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>("nav button")?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") return leaveRef.current();
      if (event.key !== "Tab") return;
      // The page behind is out of reach: keep Tab to the menu and the switch.
      const all = [...document.querySelectorAll<HTMLElement>(".mode-switch a, .menu-panel nav button, .menu-panel aside :is(a, button), .menu-panel-close")];
      const i = all.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      all[(i + (event.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={root} className={`menu-panel is-${mode}`} role="dialog" aria-modal="true" aria-label="Menu">
      {/* Pressing the page it made room for goes back to it. */}
      <div className="menu-panel-back" onClick={leave} aria-hidden="true" />
      <ScrollRail mode={mode} />
      <nav aria-label={`${ISLAND[mode]} menu`} onPointerLeave={() => unpreview(260)}>
        {ITEMS[mode].map(({ label, id }, i) => (
          <button
            key={id}
            type="button"
            style={{ "--i": i } as CSSProperties}
            aria-current={current === id ? "location" : undefined}
            onPointerEnter={() => preview(id)}
            onClick={() => {
              window.clearTimeout(restore.current);
              onPick(id);
            }}
          ><span>{label}</span></button>
        ))}
      </nav>
      <aside>
        <a href="mailto:surajadhikari01@icloud.com">Email</a>
        <a href="https://github.com/SurajAdhikari01" target="_blank" rel="noreferrer">GitHub<ArrowUpRight size={13} aria-hidden="true" /></a>
        <a href="https://www.linkedin.com/in/surajadk/" target="_blank" rel="noreferrer">LinkedIn<ArrowUpRight size={13} aria-hidden="true" /></a>
        <button type="button" onClick={toggleTheme}>{dark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}{dark ? "Day" : "Night"}</button>
      </aside>
      <button type="button" className="menu-panel-close" onClick={leave}>Close<X size={14} aria-hidden="true" /></button>
    </div>
  );
}
