import Link from "next/link";
import { signOut } from "@/auth";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";
import { ROLE_LABELS, isRole } from "@/lib/roles";
import { PageHeader } from "@/components/ui";
import { ThemeToggle } from "@/components/ThemeToggle";

export default async function SettingsPage() {
  const user = await requireUser();
  const sections = [
    { href: "/card", title: "Business card & flyer", desc: "Card ni Doc at trifold flyer (Taglish, English), para sa clinic lang: tingnan, i-download, i-print", show: true },
    { href: "/followups", title: "Follow-up", desc: "Due follow-ups, missed sessions, recall list, feedback", show: can(user.role, "booking:read") },
    { href: "/inventory", title: "Inventory", desc: "Gamot, supplies at products: stock, low-stock at expiry alerts, deliveries", show: can(user.role, "inventory:read") },
    { href: "/billing", title: "Billing", desc: "Daily collections, receivables, monthly report", show: can(user.role, "billing:read") },
    { href: "/accounting", title: "Accounting", desc: "Profit and loss, gastos, VAT at withholding, CSV para sa accountant", show: can(user.role, "accounting:read") },
    { href: "/settings/exports", title: "Reports & exports", desc: "Monday summary email, CSV downloads", show: can(user.role, "reports:read") },
    { href: "/settings/privacy", title: "Privacy & data", desc: "Data requests, erasure, retention, breach steps", show: can(user.role, "data:export") },
    { href: "/settings/audit", title: "Audit log", desc: "Who viewed or changed patient records", show: can(user.role, "audit:read") },
    { href: "/settings/followup", title: "Follow-up & billing settings", desc: "Recall timing, feedback requests, receipt header", show: can(user.role, "settings:manage") },
    { href: "/settings/schedule", title: "Schedule, fees & closed dates", desc: "Clinic hours, consultation types, blocked dates", show: can(user.role, "booking:write") },
    { href: "/consults", title: "Online konsulta", desc: "AI assistant ni Doc: Para kay Doc, e-reseta", show: can(user.role, "consult:review") },
    { href: "/settings/konsulta", title: "Online konsulta settings", desc: "Buksan sa pasyente, PRC license, PTR, Turuan si Doc AI", show: can(user.role, "settings:manage") },
    { href: "/settings/messenger", title: "Messenger & reminders", desc: "Auto-replies, AI, reminders, takeover", show: can(user.role, "settings:manage") },
    { href: "/scripts", title: "Saved scripts", desc: "Taglish replies used by the bot and inbox", show: true },
    { href: "/settings/website", title: "Website", desc: "Public clinic website: services, intro, contact", show: can(user.role, "settings:manage") },
    { href: "/settings/landing", title: "Landing page (sales funnel)", desc: "Public page for ads: offer, FAQ, inquiry form", show: can(user.role, "settings:manage") },
    { href: "/settings/campaigns", title: "Campaigns & tracking links", desc: "Know which channel brings patients", show: can(user.role, "settings:manage") },
    { href: "/settings/email", title: "Email", desc: "Clinic mailbox for patient reminders and doctor alerts", show: can(user.role, "settings:manage") },
    { href: "/settings/google", title: "Google Calendar", desc: "Two-way sync with your calendar", show: can(user.role, "settings:manage") },
    { href: "/settings/users", title: "Users & roles", desc: "Add front desk or doctor accounts later", show: can(user.role, "users:manage") },
  ];
  async function logout() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }
  return (
    <>
      <PageHeader title="More" subtitle={`${user.name} · ${isRole(user.role) ? ROLE_LABELS[user.role] : user.role} · 2FA ${user.totpEnabled ? "on" : "off"}`} action={<ThemeToggle className="btn-secondary" />} />
      <div className="grid gap-3 sm:grid-cols-2">
        {sections.filter((s) => s.show).map((s) => (
          <Link key={s.href} href={s.href} className="card hover:border-brand-500">
            <div className="font-medium">{s.title}</div>
            <div className="muted">{s.desc}</div>
          </Link>
        ))}
      </div>
      <form action={logout} className="mt-6">
        <button className="btn-secondary">Sign out</button>
      </form>
    </>
  );
}
