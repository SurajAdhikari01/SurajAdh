/*
 * What this machine can be asked to do. A page that is too much for a GPU
 * does not just run slowly: the GPU is shared, so it can freeze the browser or
 * take the page down. So heavy work is sized here, and anything that did not
 * survive its last attempt is not attempted again.
 */

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const MODEST = /intel|iris|mali|adreno|powervr|videocore|gma|vega [38]\b|radeon\(tm\) graphics|radeon graphics/i;
const CAPABLE = /apple (m\d|gpu)|nvidia|geforce|rtx|quadro|radeon (rx|pro)|intel.*arc/i;

/** A touch-first, small-screen device: a phone, with a phone's GPU memory. */
export const isPhone = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse) and (max-width: 900px)").matches;

let renderer: string | null = null;
function gpu() {
  if (renderer !== null) return renderer;
  renderer = "";
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return (renderer = "software");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { /* Unknown, then. */ }
  return renderer;
}

/** No GPU worth the name: nothing is drawn with it. */
export const isSoftware = () => SOFTWARE.test(gpu());

/** Asked for less: fewer pixels, smaller shadows, no flights over the map. */
export function isModest() {
  const n = navigator as Navigator & { deviceMemory?: number };
  if (isPhone() || isSoftware() || failed("3d") || failed("hero")) return true;
  // Brave makes these two numbers up, for privacy.
  if (!("brave" in n) && ((n.deviceMemory ?? 8) < 8 || (n.hardwareConcurrency ?? 8) <= 4)) return true;
  return MODEST.test(gpu()) && !CAPABLE.test(gpu());
}

/** Known to be up to getting the climb ready before it is asked for. */
export function isCapable() {
  const n = navigator as Navigator & { connection?: { saveData?: boolean } };
  return !n.connection?.saveData && !isModest() && CAPABLE.test(gpu());
}

/* ── What did not survive ───────────────────────────────────────────────── */

type Job = "hero" | "3d";
const key = (job: Job) => `suraj-trying-${job}`;
const FORGIVE_MS = 7 * 24 * 3600 * 1000;
const before: Partial<Record<Job, boolean>> = {};

/** True if this job was under way when the page last went down. */
export function failed(job: Job) {
  if (before[job] !== undefined) return before[job]!;
  let bad = false;
  try {
    const at = Number(localStorage.getItem(key(job)) ?? 0);
    bad = at > 0 && Date.now() - at < FORGIVE_MS;
  } catch { /* No storage: no memory of it. */ }
  return (before[job] = bad);
}

/**
 * Notes that a job is starting. Call what it returns once the job is safely
 * through. Leaving the page in the ordinary way counts as safe too: only a
 * page that froze or crashed leaves the note behind.
 */
export function attempt(job: Job) {
  const again = failed(job);
  const note = () => { try { localStorage.setItem(key(job), String(Date.now())); } catch { /* Fine. */ } };
  const clear = () => {
    window.removeEventListener("pagehide", clear);
    document.removeEventListener("visibilitychange", clear);
    // A machine it failed on once keeps its lighter version until forgiven.
    if (!again) try { localStorage.removeItem(key(job)); } catch { /* Fine. */ }
  };
  if (!again) note();
  window.addEventListener("pagehide", clear);
  document.addEventListener("visibilitychange", clear);
  return clear;
}
