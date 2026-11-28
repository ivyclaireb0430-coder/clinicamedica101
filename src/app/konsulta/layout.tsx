import type { Metadata } from "next";

// Patient pages point to the patient app manifest instead of the staff one, so "Install" / "Add to Home Screen"
// here gives the patient the konsulta app.
export const metadata: Metadata = {
  manifest: "/konsulta/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CM Konsulta", statusBarStyle: "default" },
  applicationName: "CM Konsulta",
};

export default function KonsultaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
