"use client";

import type { Mode } from "@/lib/view";

/*
 * The three views of the portfolio, as one macOS-style segmented control.
 * There is a single one, above every sheet, so it holds still while they turn.
 */

const modes: { id: Mode; label: string; name: string; href: string }[] = [
  { id: "cli", label: "CLI", name: "Terminal", href: "/#cli" },
  { id: "2d", label: "2D", name: "2D site", href: "/" },
  { id: "3d", label: "3D", name: "3D climb", href: "/explore" },
];

type Props = { value: Mode; onSelect: (mode: Mode) => void; onReach: (mode: Mode) => void; overMenu: boolean };

export function ModeSwitch({ value, onSelect, onReach, overMenu }: Props) {
  return (
    <nav className={`mode-switch is-${value}${overMenu ? " is-over-menu" : ""}`} aria-label="View">
      <div className="mode-switch-views">
      <span
        className="mode-switch-thumb"
        style={{ transform: `translateX(${modes.findIndex(({ id }) => id === value) * 100}%)` }}
        aria-hidden="true"
      />
      {modes.map(({ id, label, name, href }) => (
        <a
          key={id}
          href={href}
          className={value === id ? "is-active" : undefined}
          aria-current={value === id ? "page" : undefined}
          aria-label={`${label}, ${name}`}
          title={name}
          draggable={false}
          onPointerEnter={() => onReach(id)}
          onFocus={() => onReach(id)}
          onClick={(event) => {
            // New tabs and windows stay the browser's business.
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onSelect(id);
          }}
        >{label}</a>
      ))}
      </div>
    </nav>
  );
}
