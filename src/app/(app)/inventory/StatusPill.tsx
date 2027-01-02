import type { StockStatus } from "@/lib/inventory";

export function StatusPill({ status }: { status: StockStatus }) {
  if (status === "OUT") return <span className="badge bg-red-100 text-red-700">Out of stock</span>;
  if (status === "LOW") return <span className="badge bg-amber-100 text-amber-800">Low stock</span>;
  return <span className="badge bg-emerald-100 text-emerald-800">OK</span>;
}
