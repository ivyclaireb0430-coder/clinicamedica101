"use client";

import { useEffect, useState } from "react";
import { isStaleAppError, reloadOnce } from "@/lib/reload-once";

/** Shown instead of the bare "Application error" text. Reloads by itself when the cause is an app update. */
export function AppErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    console.error(error);
    if (isStaleAppError(error) && reloadOnce()) setReloading(true);
  }, [error]);

  return (
    <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ maxWidth: 420, textAlign: "center", fontFamily: "system-ui, sans-serif" }}>
        {reloading ? (
          <p>May bagong version ang app. Nire-reload...</p>
        ) : (
          <>
            <p style={{ fontWeight: 600, marginBottom: 8 }}>May nagka-problema sa pag-load ng page.</p>
            <p style={{ marginBottom: 16, opacity: 0.8 }}>
              Pindutin ang I-reload. Kung ganito pa rin, hintayin ng isang minuto at subukan ulit.
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => window.location.reload()}
              style={{ padding: "8px 16px", borderRadius: 8, background: "#24745e", color: "#fff", border: 0, cursor: "pointer" }}
            >
              I-reload
            </button>
            {reset && (
              <button type="button" onClick={reset} style={{ marginLeft: 8, padding: "8px 16px", borderRadius: 8, border: "1px solid #ccc", background: "transparent", cursor: "pointer" }}>
                Subukan ulit
              </button>
            )}
            {error.digest && <p style={{ marginTop: 16, fontSize: 12, opacity: 0.6 }}>Code: {error.digest}</p>}
          </>
        )}
      </div>
    </div>
  );
}
