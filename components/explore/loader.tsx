import { CHAPTERS, STATIONS } from "./world";

/*
 * The wait, as the climb ahead: the ridge is drawn from the valley to the
 * summit as the scene is really built. The reveal only moves transforms, so
 * it stays smooth while the page is busy building.
 */

const RIDGE =
  "M0 268 L40 262 L86 266 L128 244 L166 250 L204 226 L246 234 L290 206 L322 214 L368 176 L402 188 L446 170 L488 182 L530 142 L566 152 L604 128 L648 140 L690 104 L724 114 L770 92 L806 102 L850 64 L884 74 L922 46 L958 52 L1000 14";

// Where the camps stand along the ridge, left and top, in percent.
const CAMPS: [number, number][] = [[20.4, 75.3], [44.6, 56.7], [69, 34.7], [100, 4.7]];
const STEPS = ["Reading the map", "Shaping the ground", "Planting the forest", "Filling the valley", "Cutting the trail", "Setting the stones", "Painting the words", "Lighting the mountain"];

const START = 1300;
const SUMMIT = 8848;

export function ExploreLoader({ progress }: { progress: number }) {
  const at = Math.min(100, Math.round(progress * 100));
  const step = STEPS[Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length))];
  const camps = CHAPTERS.slice(1).map((c) => STATIONS.find((s) => c.kind !== "intro" && s.id === c.id)!);
  return (
    <div className="xp-load" role="progressbar" aria-label="Loading the 3D climb" aria-valuemin={0} aria-valuemax={100} aria-valuenow={at} aria-valuetext={step}>
      <div className="xp-load-head">
        <p className="xp-load-n">{Math.round(START + (SUMMIT - START) * progress).toLocaleString("en-US")}<small>m</small></p>
        <p className="xp-load-step">{step}</p>
      </div>
      <div className="xp-load-ridge" aria-hidden="true">
        <svg viewBox="0 0 1000 300" preserveAspectRatio="none"><path d={RIDGE} /></svg>
        <div className="xp-load-reveal" style={{ transform: `translateX(${at - 100}%)` }}>
          <div style={{ transform: `translateX(${100 - at}%)` }}>
            <svg viewBox="0 0 1000 300" preserveAspectRatio="none">
              <path className="is-fill" d={`${RIDGE} V300 H0 Z`} />
              <path d={RIDGE} />
            </svg>
          </div>
        </div>
        {camps.map((camp, i) => (
          <span
            key={camp.id}
            className={`xp-load-camp${at >= CAMPS[i][0] ? " is-reached" : ""}`}
            style={{ left: `${CAMPS[i][0]}%`, top: `${CAMPS[i][1]}%` }}
          ><b>{camp.name}</b></span>
        ))}
      </div>
    </div>
  );
}
