import { NextRequest, NextResponse } from "next/server";
import { requireUser, canTuition } from "@/lib/auth";
import { computeTuitionMonth, normalizeMonth } from "@/lib/server/tuition";

export async function GET(req: NextRequest) {
  const started = performance.now();
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canTuition(user)) return NextResponse.json({ error: "Không có quyền xem học phí" }, { status: 403 });

  const monthKey = normalizeMonth(new URL(req.url).searchParams.get("month"));
  try {
    const m = await computeTuitionMonth(monthKey);
    return NextResponse.json(
      {
        ok: true,
        monthKey,
        unitPrice: m.unitPrice,
        tuitionMode: "prepaid_monthly_with_adjustments",
        rollups: m.rollups,
        payments: m.payments,
        tuitionMessages: m.tuitionMessages,
      },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
          "Server-Timing": `queries;dur=${m.timings.queries.toFixed(1)},arrears;dur=${m.timings.arrears.toFixed(1)},total;dur=${(performance.now() - started).toFixed(1)}`,
        },
      },
    );
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Không tải được học phí" }, { status: 500 });
  }
}
