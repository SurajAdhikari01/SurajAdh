"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import dynamic from "next/dynamic";
import type { TerminalProject } from "@/components/portfolio-terminal";
import { getView, home, toggleMenu, setView, travelTo, useView } from "@/lib/view";

const loadTerminal = () => import("@/components/portfolio-terminal").then((m) => m.PortfolioTerminal);
const PortfolioTerminal = dynamic(loadTerminal, { ssr: false });

/*
 * The home page's own controls, and the terminal that shares the page with
 * the site: whichever of the two is not showing is hidden and inert.
 */
export function Sidebar({ projects }: { projects: TerminalProject[] }) {
  const [isDark, setIsDark] = useState(false);
  const [cliMode, setCliMode] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const { climb } = useView();

  // Coming back to /#cli from the climb opens the terminal before the page
  // paints. A fresh load always rests on the site.
  useLayoutEffect(() => {
    const setMode = (cli: boolean) => {
      if (cli) setTerminal(true);
      setCliMode(cli);
      setView({ cli });
      // The address keeps the mode, so reload, Back and links land on it.
      const { hash, pathname, search } = window.location;
      if (cli !== (hash === "#cli")) window.history.replaceState(window.history.state, "", cli ? "#cli" : pathname + search);
    };
    const openFromHash = () => { if (window.location.hash === "#cli") setMode(true); };
    setView({ cli: false });
    if (getView().landed) openFromHash();
    else setMode(false);
    const release = home.on((mode) => setMode(mode === "cli"));
    window.addEventListener("hashchange", openFromHash);
    return () => {
      release();
      window.removeEventListener("hashchange", openFromHash);
    };
  }, []);

  useLayoutEffect(() => {
    document.querySelectorAll<HTMLElement>("#main-content, .gui-chrome-layer").forEach((el) => { el.inert = cliMode || climb; });
  }, [cliMode, climb]);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("suraj-theme"); } catch { /* Optional preference. */ }
    const dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    // Followed, not just set here: the menu and the terminal change it too.
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !getView().climb) {
        event.preventDefault();
        travelTo.call(getView().cli ? "2d" : "cli");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

  useEffect(() => {
    if (!cliMode) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [cliMode]);

  const toggleTheme = () => {
    const next = !isDark;
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("suraj-theme", next ? "dark" : "light"); } catch { /* Keep in-session state. */ }
  };

  return (
    <>
      <div className="gui-chrome-layer">
        <div className="site-controls">
          <button type="button" className="control-button theme-control" onClick={toggleTheme} aria-label={isDark ? "Use light theme" : "Use dark theme"}>
            {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </button>
          <button type="button" className="control-button menu-control" onClick={toggleMenu} data-menu-button aria-haspopup="dialog">
            Menu<i className="menu-symbol" aria-hidden="true"><b /><b /></i>
          </button>
        </div>
      </div>

      <section className={`cli-site-mode${cliMode ? " is-open" : ""}`} aria-label="Terminal" inert={!cliMode || climb}>
        {terminal && <PortfolioTerminal projects={projects} autoFocus={cliMode && !climb} onExit={() => travelTo.call("2d")} />}
      </section>
    </>
  );
}
