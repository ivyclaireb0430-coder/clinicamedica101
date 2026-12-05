import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { addDays, addMonths, formatDate, formatMonth, formatTime, manilaDateString, manilaToUtc, monthGrid, startOfWeek, todayManila } from "@/lib/time";
import { appointmentStatusLabel } from "@/lib/constants";
import { PageHeader, StatusBadge } from "@/components/ui";
import { VIDEO_HOLD_STATUSES, parseVideoOptions } from "@/lib/consult/schedule";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ date?: string; view?: string }> }) {
  await requirePermission("booking:read");
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : todayManila();
  const view: "day" | "week" | "month" = sp.view === "week" || sp.view === "month" ? sp.view : "day";
  const week = view === "week";
  const month = view === "month";
  const { from, to } = month ? monthGrid(date) : { from: week ? startOfWeek(date) : date, to: addDays(week ? startOfWeek(date) : date, week ? 7 : 1) };
  const days = Math.round((manilaToUtc(to, "00:00").getTime() - manilaToUtc(from, "00:00").getTime()) / 86_400_000);

  const [appointments, busy, blocked, offers, videoCalls] = await Promise.all([
    db.appointment.findMany({
      where: { startAt: { gte: manilaToUtc(from, "00:00"), lt: manilaToUtc(to, "00:00") }, status: { notIn: ["RESCHEDULED"] } },
      orderBy: { startAt: "asc" },
      include: { lead: { select: { firstName: true, lastName: true } }, consultationType: { select: { name: true } } },
    }),
    db.externalBusy.findMany({
      where: { startAt: { lt: manilaToUtc(to, "00:00") }, endAt: { gt: manilaToUtc(from, "00:00") } },
      orderBy: { startAt: "asc" },
    }),
    db.blockedDate.findMany({ where: { date: { gte: from, lt: to } } }),
    db.consultSession.findMany({ where: { videoStatus: "PROPOSED", status: { in: VIDEO_HOLD_STATUSES } }, select: { id: true, firstName: true, videoOptions: true } }),
    // Doc's online konsulta video calls hold their time like an appointment.
    db.consultSession.findMany({
      where: { videoStatus: "CONFIRMED", videoAt: { gte: manilaToUtc(from, "00:00"), lt: manilaToUtc(to, "00:00") }, status: { in: VIDEO_HOLD_STATUSES } },
      orderBy: { videoAt: "asc" },
      select: { id: true, firstName: true, lastName: true, videoAt: true, videoEndAt: true },
    }),
  ]);

  const dayList = Array.from({ length: days }, (_, i) => addDays(from, i));
  const step = week ? 7 : 1;
  const move = (n: number) => (month ? addMonths(date, n) : addDays(date, n * step));
  const link = (d: string, v: string = view) => `/calendar?date=${d}&view=${v}`;
  const today = todayManila();

  return (
    <>
      <PageHeader title="Calendar" action={<Link href={`/calendar/new?date=${date}`} className="btn">+ Book</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={link(move(-1))} className="btn-secondary px-3">‹</Link>
        <Link href={link(todayManila())} className="btn-secondary">Today</Link>
        <Link href={link(move(1))} className="btn-secondary px-3">›</Link>
        <span className="font-medium">{month ? formatMonth(date) : week ? `Week of ${formatDate(manilaToUtc(from, "12:00"))}` : formatDate(manilaToUtc(date, "12:00"))}</span>
        <div className="ml-auto flex gap-1">
          <Link href={link(date, "day")} className={view === "day" ? "btn" : "btn-secondary"}>Day</Link>
          <Link href={link(date, "week")} className={week ? "btn" : "btn-secondary"}>Week</Link>
          <Link href={link(date, "month")} className={month ? "btn" : "btn-secondary"}>Month</Link>
        </div>
      </div>

      {month ? (
        <MonthGrid
          days={dayList}
          month={date.slice(0, 7)}
          today={today}
          dayHref={(d) => link(d, "day")}
          entriesFor={(d) => {
            const items: MonthEntry[] = [
              ...appointments
                .filter((a) => manilaDateString(a.startAt) === d)
                .map((a) => ({ key: a.id, at: a.startAt, kind: "appt" as const, href: `/appointments/${a.id}`, text: `${a.lead.firstName} ${a.lead.lastName}`, title: `${a.consultationType.name} · ${appointmentStatusLabel(a.status)}`, cancelled: a.status === "CANCELLED" || a.status === "NO_SHOW" })),
              ...videoCalls
                .filter((v) => v.videoAt && manilaDateString(v.videoAt) === d)
                .map((v) => ({ key: v.id, at: v.videoAt!, kind: "video" as const, href: `/consults/${v.id}`, text: `📹 ${v.firstName} ${v.lastName}`, title: "Online konsulta video call" })),
              ...offers.flatMap((o) =>
                parseVideoOptions(o.videoOptions)
                  .filter((t) => manilaDateString(t) === d)
                  .map((t) => ({ key: `${o.id}-${t.toISOString()}`, at: t, kind: "hold" as const, href: `/consults/${o.id}`, text: `📹 Hold: ${o.firstName}`, title: `Naka-hold: video call na inalok kay ${o.firstName}, hinihintay pumili` })),
              ),
              ...busy
                .filter((b) => manilaDateString(b.startAt) === d)
                .map((b) => ({ key: b.id, at: b.startAt, kind: "busy" as const, text: "Busy", title: `${formatTime(b.startAt)}–${formatTime(b.endAt)} · Busy (Google Calendar)` })),
            ];
            items.sort((x, y) => x.at.getTime() - y.at.getTime());
            const block = blocked.find((b) => b.date === d);
            return { items, closed: block ? `Closed${block.reason ? `: ${block.reason}` : ""}` : null };
          }}
        />
      ) : (
      <div className={week ? "grid gap-3 md:grid-cols-7" : "space-y-3"}>
        {dayList.map((d) => {
          const dayAppts = appointments.filter((a) => manilaDateString(a.startAt) === d);
          const dayBusy = busy.filter((b) => manilaDateString(b.startAt) === d);
          const dayVideo = videoCalls.filter((v) => v.videoAt && manilaDateString(v.videoAt) === d);
          const dayHolds = offers.flatMap((o) => parseVideoOptions(o.videoOptions).filter((t) => manilaDateString(t) === d).map((t) => ({ ...o, at: t })));
          const block = blocked.find((b) => b.date === d);
          return (
            <div key={d} className={week ? "card p-2" : ""}>
              {week && (
                <Link href={link(d, "day")} className="mb-2 block text-xs font-semibold text-slate-600">
                  {formatDate(manilaToUtc(d, "12:00"))}
                </Link>
              )}
              {block && <p className="mb-2 rounded bg-slate-100 p-2 text-xs">Closed{block.reason ? `: ${block.reason}` : ""}</p>}
              <ul className="space-y-2">
                {dayAppts.map((a) => (
                  <li key={a.id}>
                    <Link href={`/appointments/${a.id}`} className={`block rounded-lg border border-slate-200 bg-white hover:border-brand-500 ${week ? "p-2 text-xs" : "card p-3"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{formatTime(a.startAt)}</span>
                        {!week && <StatusBadge status={a.status} label={appointmentStatusLabel(a.status)} />}
                      </div>
                      <div>{a.lead.firstName} {a.lead.lastName}</div>
                      <div className="muted text-xs">{a.consultationType.name}</div>
                    </Link>
                  </li>
                ))}
                {dayVideo.map((v) => (
                  <li key={v.id}>
                    <Link href={`/consults/${v.id}`} className={`block rounded-lg border border-sky-300 bg-sky-50 hover:border-brand-500 ${week ? "p-2 text-xs" : "card p-3"}`}>
                      <span className="font-medium">
                        {formatTime(v.videoAt!)}
                        {v.videoEndAt && <>–{formatTime(v.videoEndAt)}</>}
                      </span>
                      <div>
                        {v.firstName} {v.lastName}
                      </div>
                      <div className="muted text-xs">📹 Online konsulta video call</div>
                    </Link>
                  </li>
                ))}
                {dayHolds.map((h) => (
                  <li key={`${h.id}-${h.at.toISOString()}`}>
                    <Link href={`/consults/${h.id}`} className="block rounded-lg border border-dashed border-sky-300 p-2 text-xs text-sky-800">
                      {formatTime(h.at)} · 📹 Naka-hold: video call na inalok kay {h.firstName}, hinihintay pumili
                    </Link>
                  </li>
                ))}
                {dayBusy.map((b) => (
                  <li key={b.id} className="rounded-lg border border-dashed border-slate-300 p-2 text-xs text-slate-500">
                    {formatTime(b.startAt)}–{formatTime(b.endAt)} · Busy (Google Calendar)
                  </li>
                ))}
                {!week && dayAppts.length === 0 && dayBusy.length === 0 && dayVideo.length === 0 && dayHolds.length === 0 && <li className="muted">Walang appointments.</li>}
              </ul>
            </div>
          );
        })}
      </div>
      )}
    </>
  );
}

type MonthEntry = { key: string; at: Date; kind: "appt" | "video" | "hold" | "busy"; href?: string; text: string; title: string; cancelled?: boolean };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_CHIPS = 3;
const chipClass: Record<MonthEntry["kind"], string> = {
  appt: "bg-brand-50 text-brand-800 hover:bg-brand-100",
  video: "bg-sky-50 text-sky-800 hover:bg-sky-100",
  hold: "border border-dashed border-sky-300 text-sky-800",
  busy: "border border-dashed border-slate-300 text-slate-500",
};
const dotClass: Record<MonthEntry["kind"], string> = {
  appt: "bg-emerald-500",
  video: "bg-sky-500",
  hold: "border border-sky-500",
  busy: "bg-slate-400",
};

/** Month view: Monday-start grid. Desktop shows the first few entries per day; phone shows dots. Tap a day to open its Day view. */
function MonthGrid({ days, month, today, dayHref, entriesFor }: {
  days: string[];
  month: string;
  today: string;
  dayHref: (d: string) => string;
  entriesFor: (d: string) => { items: MonthEntry[]; closed: string | null };
}) {
  return (
    <div className="card overflow-hidden p-0">
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-2">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const { items, closed } = entriesFor(d);
          const inMonth = d.startsWith(month);
          const isToday = d === today;
          const extra = items.length - MAX_CHIPS;
          const lastRow = i >= days.length - 7;
          return (
            <div
              key={d}
              className={`relative min-h-[4.25rem] border-slate-200 p-1 sm:min-h-[7.5rem] sm:p-1.5 ${i % 7 !== 6 ? "border-r" : ""} ${lastRow ? "" : "border-b"} ${closed ? "bg-slate-100" : !inMonth ? "bg-slate-50" : ""}`}
            >
              {/* Phone: the whole cell opens the Day view. */}
              <Link href={dayHref(d)} className="absolute inset-0 sm:hidden" aria-label={formatDate(manilaToUtc(d, "12:00"))} />
              <div className="flex items-center justify-between">
                <Link
                  href={dayHref(d)}
                  className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${isToday ? "bg-brand-600 text-white" : inMonth ? "text-slate-700 hover:bg-slate-100" : "text-slate-400 hover:bg-slate-100"}`}
                >
                  {Number(d.slice(8))}
                </Link>
                {closed && <span className="hidden truncate text-[10px] text-slate-500 sm:inline" title={closed}>{closed}</span>}
              </div>

              {/* Phone: coloured dots + count */}
              <div className="mt-1 flex flex-wrap items-center gap-0.5 sm:hidden">
                {closed && <span className="text-[10px] leading-none text-slate-500">Closed</span>}
                {items.slice(0, 4).map((e) => (
                  <span key={e.key} className={`h-1.5 w-1.5 rounded-full ${dotClass[e.kind]} ${e.cancelled ? "opacity-40" : ""}`} />
                ))}
                {items.length > 4 && <span className="text-[10px] leading-none text-slate-500">+{items.length - 4}</span>}
              </div>

              {/* Desktop: first few entries, then "+N pa" */}
              <ul className="mt-1 hidden space-y-0.5 sm:block">
                {items.slice(0, MAX_CHIPS).map((e) => {
                  const body = (
                    <>
                      <span className="font-medium">{formatTime(e.at)}</span> {e.text}
                    </>
                  );
                  const cls = `block truncate rounded px-1 py-0.5 text-[11px] leading-tight ${chipClass[e.kind]} ${e.cancelled ? "line-through opacity-60" : ""}`;
                  return (
                    <li key={e.key}>
                      {e.href ? (
                        <Link href={e.href} className={cls} title={e.title}>
                          {body}
                        </Link>
                      ) : (
                        <span className={cls} title={e.title}>
                          {body}
                        </span>
                      )}
                    </li>
                  );
                })}
                {extra > 0 && (
                  <li>
                    <Link href={dayHref(d)} className="block px-1 text-[11px] font-medium text-sky-700 hover:underline">
                      +{extra} pa
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
