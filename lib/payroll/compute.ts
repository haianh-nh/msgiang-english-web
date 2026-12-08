// Monthly pay from lessons. Pure: the server loader gathers the input, closing stores the output.
//
// Every lesson has a kind with its own hourly rate: regular group class ("main"), 1-1, tutoring
// (học kèm). A dạy bù takes its class's kind. 1-1 / tutoring rates left empty = the main rate.
// Hourly staff: every hour taught (as teacher or TA) × the rate of its kind.
// Fixed staff: the base covers their own regular group lessons only; everything else (dạy bù of a
//              group class, 1-1, tutoring, covering someone) is added at its rate. Losing a lesson
//              that is in the base (someone covered it, or cancelled "Giáo viên nghỉ") deducts it.
// Late attendance (first save after 00:00 of the lesson day, from penalty.from): teacher and TA
// share the penalty, a teacher alone pays it all. Past lessons not attended block closing.

export type Role = "teacher" | "ta";
export type Lesson = {
  key: string; date: string; start: string; end: string; className: string;
  kind: "regular" | "class_makeup" | "tutoring";
  /** The class is a 1-1 class (official_classes.is_one_on_one). */
  oneOnOne?: boolean;
  teacherId: string | null; taId: string | null;
  sub: { teacher?: string; ta?: string };
  cancelled: null | "teacher" | "center";
  firstSavedAt: string | null;
  attended: boolean;
};
export type Rate = {
  teacherId: string; payType: "fixed" | "hourly"; baseSalary: number;
  /** Regular group class rate per hour. */
  hourlyRate: number;
  /** Per hour for 1-1 / tutoring; null = same as hourlyRate. */
  oneOnOneRate?: number | null; tutoringRate?: number | null;
  effectiveMonth: string;
};
export type LessonCat = "main" | "one_on_one" | "tutoring";
export const lessonCat = (l: Pick<Lesson, "kind" | "oneOnOne">): LessonCat => (l.kind === "tutoring" ? "tutoring" : l.oneOnOne ? "one_on_one" : "main");
/** The rate a person gets per hour for a lesson of this kind. */
export function rateOfCat(r: Rate | null, cat: LessonCat): number {
  if (!r) return 0;
  if (cat === "one_on_one" && r.oneOnOneRate != null) return r.oneOnOneRate;
  if (cat === "tutoring" && r.tutoringRate != null) return r.tutoringRate;
  return r.hourlyRate;
}
export type PayrollInput = {
  month: string; nowMs: number; lessons: Lesson[]; rates: Rate[];
  penalty: { amount: number; from: string };
  reimbursements: { id: string; teacherId: string; amount: number; purpose: string }[];
  adjustments: { id: string; teacherId: string; amount: number; note: string }[];
};
export type PayItem = {
  key: string; date: string; start: string; end: string; className: string; role: Role; hours: number; amount: number;
  /** Lesson kind (older closed snapshots have none = main). */
  cat?: LessonCat;
  type: "teach" | "cover" | "extra" | "covered" | "absent" | "late";
};
export type PayLine = {
  teacherId: string; rate: Rate | null; payType: "fixed" | "hourly" | null; base: number;
  hours: number; items: PayItem[]; penalties: number; reimbursements: number; adjustments: number;
  reimbursementItems: PayrollInput["reimbursements"]; adjustmentItems: PayrollInput["adjustments"];
  total: number; unattended: string[]; missingRate: boolean;
};

const minutes = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const hoursOf = (l: Lesson) => Math.max(0, minutes(l.end) - minutes(l.start)) / 60;
const vn = (date: string, hm: string) => Date.parse(`${date}T${hm}:00+07:00`);

export function rateFor(rates: Rate[], teacherId: string, month: string): Rate | null {
  let pick: Rate | null = null;
  for (const r of rates) if (r.teacherId === teacherId && r.effectiveMonth <= month && (!pick || r.effectiveMonth > pick.effectiveMonth)) pick = r;
  return pick;
}

export function computePayroll(input: PayrollInput): Record<string, PayLine> {
  const out: Record<string, PayLine> = {};
  const line = (id: string): PayLine => {
    if (!out[id]) {
      const rate = rateFor(input.rates, id, input.month);
      out[id] = {
        teacherId: id, rate, payType: rate?.payType || null, base: rate?.payType === "fixed" ? rate.baseSalary : 0,
        hours: 0, items: [], penalties: 0, reimbursements: 0, adjustments: 0, reimbursementItems: [], adjustmentItems: [],
        total: 0, unattended: [], missingRate: !rate,
      };
    }
    return out[id];
  };
  const isFixed = (id: string) => line(id).payType === "fixed";
  const push = (id: string, l: Lesson, role: Role, hours: number, amount: number, type: PayItem["type"]) =>
    line(id).items.push({ key: l.key, date: l.date, start: l.start, end: l.end, className: l.className, role, hours, amount, type, cat: lessonCat(l) });

  for (const r of input.rates) if (rateFor(input.rates, r.teacherId, input.month)) line(r.teacherId);

  for (const l of input.lessons) {
    const h = hoursOf(l);
    const cat = lessonCat(l);
    const pay = (id: string) => Math.round(h * rateOfCat(line(id).rate, cat));
    const inBase = l.kind === "regular" && cat === "main"; // what a fixed salary already covers
    const original: Record<Role, string | null> = { teacher: l.teacherId, ta: l.taId };

    if (l.cancelled) {
      if (l.cancelled === "teacher" && inBase) {
        for (const role of ["teacher", "ta"] as Role[]) {
          const id = original[role];
          if (id && isFixed(id)) push(id, l, role, 0, -pay(id), "absent");
        }
      }
      continue;
    }
    if (vn(l.date, l.end) > input.nowMs) continue; // not taught yet

    const effective: Record<Role, string | null> = { teacher: l.sub.teacher || l.teacherId, ta: l.sub.ta || l.taId };
    for (const role of ["teacher", "ta"] as Role[]) {
      const id = effective[role];
      if (!id) continue;
      const covering = !!l.sub[role] && l.sub[role] !== original[role];
      const ln = line(id);
      ln.hours += h;
      if (!l.attended) ln.unattended.push(l.key);
      if (covering) push(id, l, role, h, pay(id), "cover");
      else if (!isFixed(id)) push(id, l, role, h, pay(id), "teach");
      else if (!inBase) push(id, l, role, h, pay(id), "extra");
      else push(id, l, role, h, 0, "teach");

      const orig = original[role];
      if (covering && orig && isFixed(orig) && inBase) push(orig, l, role, 0, -pay(orig), "covered");
    }

    // Late attendance penalty.
    if (input.penalty.amount > 0 && l.attended && l.firstSavedAt && l.date >= input.penalty.from) {
      const deadline = vn(l.date, "00:00") + 24 * 3600_000;
      if (Date.parse(l.firstSavedAt) > deadline) {
        const t = effective.teacher, ta = effective.ta;
        const half = Math.floor(input.penalty.amount / 2);
        if (t) push(t, l, "teacher", 0, -(ta ? input.penalty.amount - half : input.penalty.amount), "late");
        if (ta) push(ta, l, "ta", 0, -half, "late");
      }
    }
  }

  for (const r of input.reimbursements) { const ln = line(r.teacherId); ln.reimbursements += r.amount; ln.reimbursementItems.push(r); }
  for (const a of input.adjustments) { const ln = line(a.teacherId); ln.adjustments += a.amount; ln.adjustmentItems.push(a); }

  for (const ln of Object.values(out)) {
    ln.hours = Math.round(ln.hours * 100) / 100;
    ln.penalties = 0 - ln.items.filter((i) => i.type === "late").reduce((n, i) => n + i.amount, 0) || 0;
    if (ln.missingRate) {
      ln.items = ln.items.map((i) => ({ ...i, amount: 0 }));
      ln.penalties = 0;
    }
    const lessons = ln.items.reduce((n, i) => n + i.amount, 0);
    ln.total = ln.base + lessons + ln.reimbursements + ln.adjustments;
  }
  return out;
}
