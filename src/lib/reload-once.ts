// After an update, a page that was already open can ask for app files from the old version that are gone.
// These helpers reload the page once so it picks up the new version, without looping if that doesn't help.

const KEY = "cm101-reloaded-at";
const MIN_GAP_MS = 20_000;

/** True when the error is a missing app file from an older version (Next.js / webpack chunk error). */
export function isStaleAppError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null;
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`;
  return /ChunkLoadError|Loading (CSS )?chunk|Failed to load chunk|dynamically imported module|Failed to find Server Action/i.test(text);
}

/** Reload the page unless it was already reloaded for this in the last 20 seconds. Returns true if it reloads. */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < MIN_GAP_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // sessionStorage blocked: still reload once; the worst case is one extra reload.
  }
  window.location.reload();
  return true;
}

/**
 * Inline script for the root layout. Runs before React: if an app file under /_next/ fails to load
 * (a page opened from the old version during an update), wait 2 seconds and reload once.
 */
export const STALE_FILE_RELOAD_SCRIPT = `(function(){var K="${KEY}";window.addEventListener("error",function(e){var t=e&&e.target;if(!t||(t.tagName!=="SCRIPT"&&t.tagName!=="LINK"))return;var u=t.src||t.href||"";if(u.indexOf("/_next/")<0)return;try{var l=+(sessionStorage.getItem(K)||0);if(Date.now()-l<${MIN_GAP_MS})return;sessionStorage.setItem(K,String(Date.now()))}catch(x){}setTimeout(function(){location.reload()},2000)},true)})();`;
