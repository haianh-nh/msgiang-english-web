// A class schedule can change part-way through: each row of official_class_schedules carries
// effective_from (NULL = since the class started). On a given date the class follows the rows
// with the latest effective_from not after that date. Shared by server and browser code.

export type ScheduleRow = { day_of_week: number | string; start_time: string; end_time: string; sort_order?: number | null; effective_from?: string | null };
export type ScheduleVersion<R extends ScheduleRow = ScheduleRow> = { from: string; rows: R[] };

/** Versions in date order; the first has from "" (since the class started). */
export function versionsOf<R extends ScheduleRow>(rows: R[] = []): ScheduleVersion<R>[] {
  const byFrom = new Map<string, R[]>();
  for (const r of rows || []) {
    const from = String(r?.effective_from || "").slice(0, 10);
    byFrom.set(from, [...(byFrom.get(from) || []), r]);
  }
  return Array.from(byFrom.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([from, list]) => ({ from, rows: [...list].sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)) }));
}

/** Rows in force on `date` (YYYY-MM-DD). Before the first dated version, the oldest version applies. */
export function rowsOn<R extends ScheduleRow>(rows: R[] = [], date: string): R[] {
  const versions = versionsOf(rows);
  if (!versions.length) return [];
  let pick = versions[0];
  for (const v of versions) if (v.from <= date) pick = v;
  return pick.rows;
}

/** The newest version (may start in the future): what an edit form starts from. */
export function latestVersion<R extends ScheduleRow>(rows: R[] = []): ScheduleVersion<R> | null {
  const versions = versionsOf(rows);
  return versions.length ? versions[versions.length - 1] : null;
}

export const vnToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
