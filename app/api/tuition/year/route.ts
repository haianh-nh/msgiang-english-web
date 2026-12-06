import { NextRequest, NextResponse } from "next/server";
import { requireUser, canTuition } from "@/lib/auth";
import { computeTuitionMonth, currentMonthKey, summarizeMonth, type MonthCache } from "@/lib/server/tuition";

/** Yearly tuition summary: one line per month of the year. */
export async function GET(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canTuition(user)) return NextResponse.json({ error: "Không có quyền xem học phí" }, { status: 403 });

  const raw = new URL(req.url).searchParams.get("year") || currentMonthKey().slice(0, 4);
  const year = /^\d{4}$/.test(raw) && Number(raw) >= 2020 && Number(raw) <= 2100 ? raw : currentMonthKey().slice(0, 4);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  try {
    const rows = [];
    const cache: MonthCache = new Map(); // each month is computed once for the whole year
    // A few months at a time keeps the database load modest.
    for (let i = 0; i < months.length; i += 4) {
      const part = await Promise.all(months.slice(i, i + 4).map((m) => computeTuitionMonth(m, cache)));
      rows.push(...part.map(summarizeMonth));
    }
    return NextResponse.json({ ok: true, year, currentMonth: currentMonthKey(), months: rows }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Không tải được tổng học phí năm" }, { status: 500 });
  }
}
