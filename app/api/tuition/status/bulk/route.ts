import { NextRequest, NextResponse } from "next/server";
import { requireUser, canTuition } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { computeTuitionMonth, currentMonthKey, invoiceSnapshot } from "@/lib/server/tuition";

function normalizeMonth(v: any) {
  const s = String(v || "");
  return /^\d{4}-\d{2}$/.test(s) ? s : currentMonthKey();
}

function isMissingAdjustmentTable(error: any) {
  const text = `${error?.code || ""} ${error?.message || ""}`.toLowerCase();
  return text.includes("pgrst205") || text.includes("does not exist") || text.includes("could not find the table") || text.includes("schema cache");
}

export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canTuition(user)) return NextResponse.json({ error: "Không có quyền cập nhật học phí" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const monthKey = normalizeMonth(body.monthKey || body.month);
  const action = String(body.action || "sent");
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (!["sent", "unsent", "paid", "unpaid"].includes(action)) {
    return NextResponse.json({ error: "Bulk action không hợp lệ" }, { status: 400 });
  }
  if (!rawItems.length) return NextResponse.json({ error: "Danh sách học sinh trống" }, { status: 400 });
  if (rawItems.length > 500) return NextResponse.json({ error: "Mỗi lần chỉ xử lý tối đa 500 học sinh" }, { status: 400 });

  const unique = new Map<string, any>();
  for (const raw of rawItems) {
    const studentId = String(raw?.studentId || raw?.id || "").trim();
    if (!studentId) continue;
    unique.set(studentId, { studentId, snapshot: null as Record<string, number> | null });
  }
  const items = Array.from(unique.values());
  if (!items.length) return NextResponse.json({ error: "Không có học sinh hợp lệ" }, { status: 400 });
  if (action === "paid" || action === "unpaid") {
    // Old debt is settled only when asked; the screen's totals are this month only.
    return bulkPaid(user, monthKey, action, items.map((i) => i.studentId), body.includeArrears === true);
  }
  if (action === "sent") {
    // Snapshots come from the server's own calculation, not from the browser.
    try {
      const { rollups } = await computeTuitionMonth(monthKey);
      for (const item of items) item.snapshot = invoiceSnapshot(rollups[item.studentId]);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "Không tính được học phí" }, { status: 500 });
    }
  }

  const now = new Date().toISOString();
  const rows = items.map((item) => ({
    month_key: monthKey,
    student_id: item.studentId,
    message_sent: action === "sent",
    message_sent_at: action === "sent" ? now : null,
    message_sent_by: action === "sent" ? user.id : null,
    updated_at: now,
    ...(item.snapshot ? { snapshot: item.snapshot } : {}),
  }));

  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("official_tuition_status")
    .upsert(rows, { onConflict: "month_key,student_id" })
    .select("month_key,student_id,message_sent,message_sent_at,message_sent_by");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let adjustmentWarning = "";
  const studentIds = items.map((item) => item.studentId);
  try {
    if (action === "sent") {
      const { error: adjustmentError } = await supabase
        .from("official_tuition_adjustments")
        .update({ status: "included", included_at: now, included_by: user.id, updated_at: now })
        .eq("target_month", monthKey)
        .in("student_id", studentIds)
        .eq("status", "pending");
      if (adjustmentError && !isMissingAdjustmentTable(adjustmentError)) adjustmentWarning = adjustmentError.message;
    } else {
      const { data: current, error: currentError } = await supabase
        .from("official_tuition_status")
        .select("student_id,paid,message_sent")
        .eq("month_key", monthKey)
        .in("student_id", studentIds);
      if (currentError) throw currentError;
      const unlockedIds = (current || [])
        .filter((row: any) => !row.paid && !row.message_sent)
        .map((row: any) => String(row.student_id));
      if (unlockedIds.length) {
        const { error: adjustmentError } = await supabase
          .from("official_tuition_adjustments")
          .update({ status: "pending", included_at: null, included_by: null, updated_at: now })
          .eq("target_month", monthKey)
          .in("student_id", unlockedIds)
          .eq("status", "included");
        if (adjustmentError && !isMissingAdjustmentTable(adjustmentError)) adjustmentWarning = adjustmentError.message;
      }
    }
  } catch (e: any) {
    if (!isMissingAdjustmentTable(e)) adjustmentWarning = e?.message || "Không cập nhật được trạng thái khoản phát sinh";
  }

  return NextResponse.json({
    ok: true,
    processed: data?.length || rows.length,
    studentIds,
    items: data || [],
    adjustmentWarning: adjustmentWarning || undefined,
  });
}

/**
 * "Đã nộp tất cả" / "Hủy nộp tất cả". Same rules as one student:
 * paid settles this month, plus the months the server sees as owed when includeArrears is set
 * (snapshot only on this month);
 * unpaid reverts this month only.
 */
async function bulkPaid(user: any, monthKey: string, action: "paid" | "unpaid", studentIds: string[], includeArrears = false) {
  const supabase = supabaseAdmin();
  const now = new Date().toISOString();
  let warning = "";

  if (action === "paid") {
    let rollups: Record<string, any>;
    try {
      rollups = (await computeTuitionMonth(monthKey)).rollups;
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "Không tính được học phí" }, { status: 500 });
    }
    // Only students with something to pay (this month, or old debt when it is included).
    const payable = studentIds.filter((id) => Number((includeArrears ? rollups[id]?.amount : rollups[id]?.currentAmount) || 0) > 0);
    if (!payable.length) return NextResponse.json({ error: "Không có học sinh nào cần nộp trong danh sách" }, { status: 400 });

    const rows: any[] = [];
    const monthsByStudent = new Map<string, string[]>();
    for (const id of payable) {
      const r = rollups[id];
      const months = [monthKey, ...(includeArrears ? (r.arrearsMonths || []).map((m: any) => String(m.monthKey)) : [])];
      monthsByStudent.set(id, months);
      for (const mk of months) {
        rows.push({
          month_key: mk, student_id: id, paid: true, paid_at: now, paid_by: user.id, updated_at: now,
          ...(mk === monthKey ? { snapshot: invoiceSnapshot(r) } : {}),
        });
      }
    }
    // Rows with and without a snapshot must not share one upsert (missing keys would be nulled).
    for (const part of [rows.filter((r) => r.snapshot), rows.filter((r) => !r.snapshot)]) {
      for (let i = 0; i < part.length; i += 500) {
        const { error } = await supabase.from("official_tuition_status").upsert(part.slice(i, i + 500), { onConflict: "month_key,student_id" });
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }
    // New-student adjustments of the settled months become part of the invoice.
    const groups = new Map<string, string[]>();
    for (const [id, months] of monthsByStudent) {
      const k = months.join(",");
      groups.set(k, [...(groups.get(k) || []), id]);
    }
    for (const [k, ids] of groups) {
      const { error } = await supabase
        .from("official_tuition_adjustments")
        .update({ status: "included", included_at: now, included_by: user.id, updated_at: now })
        .in("student_id", ids).in("target_month", k.split(",")).eq("status", "pending");
      if (error && !isMissingAdjustmentTable(error)) warning = error.message;
    }
    return NextResponse.json({ ok: true, processed: payable.length, studentIds: payable, adjustmentWarning: warning || undefined });
  }

  const { data: current, error: currentError } = await supabase
    .from("official_tuition_status").select("student_id,paid,message_sent").eq("month_key", monthKey).in("student_id", studentIds);
  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 });
  const paidIds = (current || []).filter((r: any) => r.paid).map((r: any) => String(r.student_id));
  if (!paidIds.length) return NextResponse.json({ error: "Không có học sinh nào đang ở trạng thái đã nộp" }, { status: 400 });
  const { error } = await supabase
    .from("official_tuition_status")
    .update({ paid: false, paid_at: null, paid_by: null, updated_at: now })
    .eq("month_key", monthKey).in("student_id", paidIds);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const unlocked = (current || []).filter((r: any) => r.paid && !r.message_sent).map((r: any) => String(r.student_id));
  if (unlocked.length) {
    const { error: adjError } = await supabase
      .from("official_tuition_adjustments")
      .update({ status: "pending", included_at: null, included_by: null, updated_at: now })
      .eq("target_month", monthKey).in("student_id", unlocked).eq("status", "included");
    if (adjError && !isMissingAdjustmentTable(adjError)) warning = adjError.message;
  }
  return NextResponse.json({ ok: true, processed: paidIds.length, studentIds: paidIds, adjustmentWarning: warning || undefined });
}
