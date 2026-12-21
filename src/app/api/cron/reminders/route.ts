import { NextResponse } from "next/server";
import { runReminders } from "@/lib/reminders";
import { runFollowUps } from "@/lib/followup";
import { runWeeklySummary } from "@/lib/weekly";
import { runVideoCallReminders } from "@/lib/consult/store";
import { runLeadNudges } from "@/lib/lead-nudges";
import { runChartRetention } from "@/lib/chart-retention";
import { runChartReading } from "@/lib/chart-ai";

// Call every 15 minutes: curl -H "Authorization: Bearer $CRON_SECRET" {APP_URL}/api/cron/reminders
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const reminders = await runReminders();
  const followUps = await runFollowUps();
  const weekly = await runWeeklySummary();
  const video = await runVideoCallReminders();
  const nudges = await runLeadNudges();
  const charts = await runChartRetention();
  const chartAi = await runChartReading(20);
  return NextResponse.json({ ok: true, result: { ...reminders, ...followUps, ...weekly, ...video, ...nudges, ...charts, ...chartAi } });
}
