"use client";

import { useState } from "react";
import { EReseta } from "@/components/EReseta";
import type { RxLine } from "@/lib/consult/store";

export type RxPatient = { name: string; age: string; sex: string; address: string; lines: RxLine[] };
type Head = { clinicName: string; clinicAddress: string; clinicPhone: string; doctorName: string; licenseNo: string; ptrNo: string; s2No: string; signatureSrc?: string };

const EMPTY: RxLine = { drug: "", form: "", qty: "", sig: "", brand: "" };

export function RxForm({ head, start, today }: { head: Head; start: RxPatient; today: string }) {
  const [name, setName] = useState(start.name);
  const [age, setAge] = useState(start.age);
  const [sex, setSex] = useState(start.sex);
  const [address, setAddress] = useState(start.address);
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  // Owner, Dec 19 2026: the clinic Rx prints without the e-signature by default, for Doc to sign by hand.
  // The signed copy is for the online konsulta. Tick the box to add the e-pirma here anyway.
  const [eSign, setESign] = useState(false);
  const [lines, setLines] = useState<RxLine[]>(start.lines.length ? start.lines : [{ ...EMPTY }]);
  const set = (i: number, k: keyof RxLine, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const filled = lines.filter((l) => l.drug.trim());

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)]">
      <div className="card space-y-3 text-sm print:hidden">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold">℞ Reseta</h1>
          <button type="button" onClick={() => window.print()} className="btn">🖨️ I-print</button>
        </div>
        {head.signatureSrc ? (
          <label className="flex items-center gap-2 rounded-lg bg-emerald-50 p-2 text-emerald-900">
            <input type="checkbox" checked={eSign} onChange={(e) => setESign(e.target.checked)} /> Ilagay ang e-pirma ni Doc
          </label>
        ) : (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Wala pang e-pirma. Ilagay ito sa Settings → Online konsulta → Pirma ni Doc.</p>
        )}
        <p className="muted">Pang-clinic: walang e-pirma, pipirmahan ni Doc sa baba. Punan, i-print, at pirmahan. Puwede ring i-print nang blangko para sulat-kamay. Hindi ito sine-save.</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="col-span-2">
            <span className="label">Pangalan ng pasyente</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            <span className="label">Edad</span>
            <input className="input" value={age} onChange={(e) => setAge(e.target.value)} inputMode="numeric" />
          </label>
          <label>
            <span className="label">Sex</span>
            <select className="input" value={sex} onChange={(e) => setSex(e.target.value)}>
              <option value="">—</option>
              <option value="FEMALE">Female</option>
              <option value="MALE">Male</option>
            </select>
          </label>
          <label className="col-span-2">
            <span className="label">Address (optional)</span>
            <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label className="col-span-2">
            <span className="label">Date</span>
            <input className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <div className="space-y-2">
          <p className="font-semibold">Mga gamot</p>
          {lines.map((l, i) => (
            <div key={i} className="space-y-1 rounded-lg border border-slate-200 p-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">#{i + 1}</span>
                {lines.length > 1 && (
                  <button type="button" className="text-xs text-red-600 underline" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Alisin</button>
                )}
              </div>
              <div className="grid grid-cols-[1fr_9rem] gap-2">
                <input className="input" placeholder="Generic, hal. Paracetamol" value={l.drug} onChange={(e) => set(i, "drug", e.target.value)} />
                <input className="input" placeholder="Form/strength, hal. 500 mg tab" value={l.form} onChange={(e) => set(i, "form", e.target.value)} />
              </div>
              <div className="grid grid-cols-[1fr_9rem] gap-2">
                <input className="input" placeholder="Brand name, hal. Biogesic" value={l.brand ?? ""} onChange={(e) => set(i, "brand", e.target.value)} />
                <input className="input" placeholder="Qty, hal. 20" value={l.qty} onChange={(e) => set(i, "qty", e.target.value)} />
              </div>
              <input className="input" placeholder="Sig:" value={l.sig} onChange={(e) => set(i, "sig", e.target.value)} />
            </div>
          ))}
          <button type="button" className="btn-secondary w-full" onClick={() => setLines((ls) => [...ls, { ...EMPTY }])}>+ Dagdag na gamot</button>
        </div>
        <label className="block">
          <span className="label">Bilin / notes (optional)</span>
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Hal. Balik after 2 weeks" />
        </label>
      </div>
      <div>
        <p className="muted mb-2 text-xs print:hidden">Preview ng ipi-print:</p>
        <EReseta {...head} signatureSrc={eSign ? head.signatureSrc : undefined} online={false} reference="" patientName={name} age={age || null} sex={sex || null} address={address} date={date} lines={filled} notes={notes} />
      </div>
    </div>
  );
}
