// The staff app manifest: lets staff "Add to Home Screen" / install with the clinic logo as the app icon.
// Served as a route (linked from the root layout) instead of app/manifest.ts so the patient pages under /konsulta
// can point to their own manifest (see src/app/konsulta/manifest.webmanifest); a file-based manifest can't be overridden.
export const dynamic = "force-static";

export function GET() {
  const manifest = {
    id: "/",
    name: "Clinica Medica 101",
    short_name: "CM 101",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#24745e",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
