import { decrypt } from "@/lib/crypto";
import { CHART_ICONS, CHART_KINDS, type ChartKind } from "@/lib/chart";

type File = { id: string; kind: string; mimeType: string; filenameEnc: string; textStatus?: string | null };

const AI_STATUS: Record<string, string> = { DONE: "🔎 nabasa ng AI", READING: "⏳ binabasa ng AI", FAILED: "⚠️ hindi nabasa ng AI" };

/** Thumbnails of a chart entry's uploads: photos show as pictures, PDFs as a tile. Tap to open the full file. */
export function ChartFiles({ files, onDelete, snippets, aiOn }: { files: File[]; onDelete?: (id: string) => React.ReactNode; snippets?: Record<string, string>; aiOn?: boolean }) {
  const groups = (Object.keys(CHART_KINDS) as ChartKind[]).map((k) => [k, files.filter((f) => f.kind === k)] as const).filter(([, fs]) => fs.length);
  if (!groups.length) return <p className="muted text-sm">Walang file.</p>;
  return (
    <div className="space-y-3">
      {groups.map(([kind, fs]) => (
        <div key={kind}>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{CHART_ICONS[kind]} {CHART_KINDS[kind]}</p>
          <div className="flex flex-wrap gap-2">
            {fs.map((f) => {
              const name = decrypt(f.filenameEnc);
              return (
                <div key={f.id} className="w-28 sm:w-32">
                  <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" title={name} className="block overflow-hidden rounded-lg border border-slate-200 bg-slate-50 hover:border-brand-500">
                    {f.mimeType.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/files/${f.id}`} alt={name} loading="lazy" className="h-32 w-full object-cover sm:h-36" />
                    ) : (
                      <div className="flex h-32 flex-col items-center justify-center gap-1 text-slate-600 sm:h-36">
                        <span className="text-3xl">📄</span>
                        <span className="text-xs font-semibold">PDF</span>
                      </div>
                    )}
                  </a>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{name}</p>
                  {aiOn && <p className="truncate text-[10px] text-slate-400">{AI_STATUS[f.textStatus ?? "READING"]}</p>}
                  {snippets?.[f.id] && <p className="mt-0.5 rounded bg-amber-50 p-1 text-[11px] leading-snug text-amber-900">{snippets[f.id]}</p>}
                  {onDelete?.(f.id)}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
