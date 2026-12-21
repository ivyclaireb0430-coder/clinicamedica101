import { decrypt } from "@/lib/crypto";
import { CHART_ICONS, CHART_KINDS, type ChartKind } from "@/lib/chart";

type File = { id: string; kind: string; mimeType: string; filenameEnc: string };

/** Thumbnails of a chart entry's uploads: photos show as pictures, PDFs as a tile. Tap to open the full file. */
export function ChartFiles({ files, onDelete }: { files: File[]; onDelete?: (id: string) => React.ReactNode }) {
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
