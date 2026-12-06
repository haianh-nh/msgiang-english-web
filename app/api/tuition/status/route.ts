import { NextRequest, NextResponse } from "next/server";
import { requireUser, canTuition } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { computeTuitionMonth, currentMonthKey, invoiceSnapshot } from "@/lib/server/tuition";

function normalizeMonth(v: any) {
  const s = String(v || "");
  return /^\d{4}-\d{2}$/.test(s) ? s : currentMonthKey();
}

function normalizeMonthKeys(value: any, fallback: string) {
  const raw = Array.isArray(value) ? value : [fallback];
  const out = raw.map(normalizeMonth).filter(Boolean);
  return Array.from(new Set(out.length ? out : [fallback]));
}

function sanitizeMaterialFee(v: any) {
  const n = Number(String(v ?? 0).replace(/[^0-9.-]/g, ""));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

function sanitizeText(v: any, max = 500) {
  return String(v || "").trim().slice(0, max);
}

export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canTuition(user)) return NextResponse.json({ error: "Không có quyền cập nhật học phí" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const studentId = String(body.studentId || "");
  const monthKey = normalizeMonth(body.monthKey || body.month);
  const action = String(body.action || "");

  if (!studentId) return NextResponse.json({ error: "Thiếu học sinh" }, { status: 400 });
  if (!["paid", "unpaid", "sent", "unsent", "material"].includes(action)) {
    return NextResponse.json({ error: "Action không hợp lệ" }, { status: 400 });
  }

  const now = new Date().toISOString();
  // The invoice snapshot and the months paid together are worked out here from the
  // same calculation as the tuition screen; the browser's numbers are not trusted.
  let snapshot: Record<string, number> | null = null;
  let monthKeys = [monthKey];
  if (action === "paid" || action === "sent" || action === "material") {
    let rollup: any = null;
    try {
      rollup = (await computeTuitionMonth(monthKey)).rollups[studentId] || null;
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "Không tính được học phí" }, { status: 500 });
    }
    if (action === "material") {
      // A material fee changed after the invoice was sent must be reflected in it,
      // otherwise a later month's "nợ cũ" would use the stale amount.
      const fee = sanitizeMaterialFee(body.materialFee ?? body.amount);
      if (rollup) {
        const r = { ...rollup, materialFee: fee };
        r.currentAmount = Math.max(0, r.tuitionAmount + fee + r.adjustmentAmount - r.creditAmount);
        r.amount = Math.max(0, r.currentAmount + r.previousDebt);
        snapshot = invoiceSnapshot(r);
      }
    } else {
      snapshot = invoiceSnapshot(rollup);
    }
    if (action === "paid") {
      const owed = new Set<string>((rollup?.arrearsMonths || []).map((m: any) => String(m.monthKey)));
      const requested = normalizeMonthKeys(body.monthKeys || body.payMonths, monthKey).filter((m) => m !== monthKey);
      // Default: settle every month the screen shows as owed. A list from the client can only narrow it.
      const extra = body.monthKeys || body.payMonths ? requested.filter((m) => owed.has(m)) : [...owed];
      monthKeys = [monthKey, ...extra];
    }
  }

  let skipSnapshot = false;
  if (action === "material" && snapshot) {
    const { data: existing } = await supabaseAdmin()
      .from("official_tuition_status").select("snapshot").eq("student_id", studentId).eq("month_key", monthKey).maybeSingle();
    skipSnapshot = !existing?.snapshot; // only refresh an invoice that already exists
  }

  const rows = monthKeys.map((mk) => {
    const patch: any = {
      month_key: mk,
      student_id: studentId,
      updated_at: now,
    };
    // Only the selected month gets this month's snapshot; an older month keeps its own
    // record (it used to be overwritten with the current month's numbers).
    if (snapshot && mk === monthKey && !skipSnapshot) patch.snapshot = snapshot;

    if (action === "paid") {
      patch.paid = true;
      patch.paid_at = now;
      patch.paid_by = user.id;
    } else if (action === "unpaid") {
      patch.paid = false;
      patch.paid_at = null;
      patch.paid_by = null;
    } else if (action === "sent") {
      patch.message_sent = true;
      patch.message_sent_at = now;
      patch.message_sent_by = user.id;
    } else if (action === "unsent") {
      patch.message_sent = false;
      patch.message_sent_at = null;
      patch.message_sent_by = null;
    } else if (action === "material") {
      patch.material_fee = sanitizeMaterialFee(body.materialFee ?? body.amount);
      patch.material_note = sanitizeText(body.materialNote ?? body.note);
      patch.material_updated_at = now;
      patch.material_updated_by = user.id;
    }

    return patch;
  });

  const { data, error } = await supabaseAdmin()
    .from("official_tuition_status")
    .upsert(rows, { onConflict: "month_key,student_id" })
    .select("month_key,student_id,paid,paid_at,paid_by,message_sent,message_sent_at,message_sent_by,material_fee,material_note,material_updated_at,material_updated_by,updated_at");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let adjustmentWarning = "";
  const adjustmentMonths = monthKeys;
  try {
    if (["paid", "sent"].includes(action)) {
      const { error: adjustmentError } = await supabaseAdmin()
        .from("official_tuition_adjustments")
        .update({ status: "included", included_at: now, included_by: user.id, updated_at: now })
        .eq("student_id", studentId)
        .in("target_month", adjustmentMonths)
        .eq("status", "pending");
      if (adjustmentError) adjustmentWarning = adjustmentError.message;
    } else if (["unpaid", "unsent"].includes(action)) {
      const { data: current } = await supabaseAdmin()
        .from("official_tuition_status")
        .select("month_key,paid,message_sent")
        .eq("student_id", studentId)
        .in("month_key", adjustmentMonths);
      const unlockedMonths = (current || [])
        .filter((row: any) => !row.paid && !row.message_sent)
        .map((row: any) => String(row.month_key));
      if (unlockedMonths.length) {
        const { error: adjustmentError } = await supabaseAdmin()
          .from("official_tuition_adjustments")
          .update({ status: "pending", included_at: null, included_by: null, updated_at: now })
          .eq("student_id", studentId)
          .in("target_month", unlockedMonths)
          .eq("status", "included");
        if (adjustmentError) adjustmentWarning = adjustmentError.message;
      }
    }
  } catch (adjustmentError: any) {
    adjustmentWarning = adjustmentError?.message || "Không cập nhật được trạng thái khoản phát sinh";
  }

  return NextResponse.json({ ok: true, items: data || [], adjustmentWarning: adjustmentWarning || undefined });
}
