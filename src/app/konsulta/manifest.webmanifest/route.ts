// The patient app: its own manifest, separate from the staff app (src/app/manifest.ts), so a patient who
// installs it gets "CM Konsulta" that opens straight to the online konsulta, not the staff login.
export const dynamic = "force-static";

export function GET() {
  const manifest = {
    id: "/konsulta",
    name: "Online Konsulta · Clinica Medica 101",
    short_name: "CM Konsulta",
    description: "Online konsulta sa Clinica Medica 101. Ikuwento ang concern, at si Doc ang sasagot at magbibigay ng reseta.",
    lang: "fil",
    start_url: "/konsulta?app=1",
    scope: "/konsulta",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#24745e",
    categories: ["medical", "health"],
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
