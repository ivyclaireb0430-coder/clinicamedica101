"use client";

import { AppErrorScreen } from "@/components/AppErrorScreen";

// Catches errors in the root layout itself, where error.tsx can't. Must render its own <html> and <body>.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body>
        <AppErrorScreen error={error} />
      </body>
    </html>
  );
}
