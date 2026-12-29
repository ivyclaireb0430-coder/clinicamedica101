import type { Metadata, Viewport } from "next";
import { STALE_FILE_RELOAD_SCRIPT } from "@/lib/reload-once";
import "./globals.css";
import "./dark-colors.css";
import "./dark-mode.css";

export const metadata: Metadata = {
  title: "Clinica Medica 101",
  description: "Clinic operating system",
  robots: { index: false, follow: false },
  // Absolute URLs for link previews (e.g. the landing page photo when shared on Facebook).
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  // Staff app. The patient konsulta pages override this with their own manifest (src/app/konsulta/layout.tsx).
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#24745e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the script below may add the "dark" class before React loads.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply the saved light/dark choice before the first paint (see ThemeToggle). */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}` }} />
        {/* After an update, reload once if this page asks for app files from the old version. */}
        <script dangerouslySetInnerHTML={{ __html: STALE_FILE_RELOAD_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
