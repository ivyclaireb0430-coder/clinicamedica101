export const ROLES = ["OWNER", "DOCTOR", "FRONT_DESK", "NURSE"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  DOCTOR: "Doctor",
  FRONT_DESK: "Front desk",
  NURSE: "Nurse (chart upload)",
};

export type Permission =
  | "leads:read"
  | "leads:write"
  | "lead_concern:read" // the short health concern on a lead
  | "clinical:read"
  | "clinical:write"
  | "booking:read"
  | "booking:write"
  | "scripts:write"
  | "settings:manage"
  | "users:manage"
  | "audit:read"
  | "billing:read" // charges, payments, receipts, daily collections
  | "billing:write"
  | "billing:void" // void a payment or charge
  | "reports:read" // receivables aging and monthly performance
  | "feedback:read" // patient feedback comments can mention health details
  | "data:export" // download lists with personal data as CSV
  | "consult:review" // online konsulta: read chats, approve replies and write e-reseta
  | "consult:train" // teach the doctor's AI assistant ("Turuan si Doc AI")
  | "inventory:read" // see stock on hand, low-stock and expiring lists
  | "inventory:write" // record supplies used, products sold, items expired or damaged
  | "inventory:manage" // add/edit items, receive deliveries (costs, suppliers), stock count adjustments, void entries
  | "chart:add" // add a patient and upload files to the patient chart (Owner, Dec 21 2026: staff too). Seeing the chart needs clinical:read.
  | "accounting:read" // profit and loss, expenses, VAT and withholding summaries
  | "accounting:write" // record an expense
  | "accounting:manage"; // void an expense, set which fees carry VAT. Owner only for now: company finances.

const MATRIX: Record<Role, Permission[]> = {
  OWNER: [
    "leads:read", "leads:write", "lead_concern:read", "clinical:read", "clinical:write",
    "booking:read", "booking:write", "scripts:write", "settings:manage", "users:manage", "audit:read",
    "billing:read", "billing:write", "billing:void", "reports:read", "feedback:read", "data:export",
    "consult:review", "consult:train", "chart:add", "inventory:read", "inventory:write", "inventory:manage",
    "accounting:read", "accounting:write", "accounting:manage",
  ],
  DOCTOR: [
    "leads:read", "leads:write", "lead_concern:read", "clinical:read", "clinical:write",
    "booking:read", "booking:write", "scripts:write",
    "billing:read", "billing:write", "reports:read", "feedback:read",
    "consult:review", "consult:train", "chart:add", "inventory:read", "inventory:write", "inventory:manage",
  ],
  // Front desk handles scheduling and inquiries but never sees health information. They can add a patient and upload
  // chart files (Owner, Dec 21 2026), but can't open the chart afterwards.
  FRONT_DESK: ["leads:read", "leads:write", "booking:read", "booking:write", "billing:read", "billing:write", "chart:add",
    "inventory:read", "inventory:write"], // inventory (Jan 1 2027): sells products and records supplies used; no costs or stock counts
  // Owner, Dec 22 2026: the nurse uploads patient charts. She finds the patient, adds a new one if needed, and uploads
  // SOAP / lab results / treatment files. No billing, inquiries editing, or reading the chart.
  NURSE: ["leads:read", "booking:read", "chart:add", "inventory:read", "inventory:write"], // records supplies used
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function can(role: string | undefined | null, permission: Permission): boolean {
  if (!isRole(role)) return false;
  return MATRIX[role].includes(permission);
}
