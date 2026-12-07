// Minimal chainable Supabase fake for route tests: records every call, answers via a handler.
export type Call = { table: string; op: string; filters: [string, string, unknown][]; payload?: unknown; opts?: unknown };
export function fakeSupabase(answer: (c: Call) => { data?: unknown; error?: unknown; count?: number }) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, op: "select", filters: [] };
    const b: any = {
      select: () => b, order: () => b, limit: () => b, single: () => b, maybeSingle: () => b, range: () => b,
      insert: (p: unknown) => { call.op = "insert"; call.payload = p; return b; },
      upsert: (p: unknown, o?: unknown) => { call.op = "upsert"; call.payload = p; call.opts = o; return b; },
      update: (p: unknown) => { call.op = "update"; call.payload = p; return b; },
      delete: () => { call.op = "delete"; return b; },
    };
    for (const f of ["eq", "neq", "gte", "lte", "lt", "gt", "in", "ilike", "or", "like", "not", "is"]) b[f] = (k: string, v: unknown) => { call.filters.push([f, k, v]); return b; };
    b.then = (res: any, rej: any) => { calls.push(call); return Promise.resolve(answer(call)).then(res, rej); };
    return b;
  };
  return { client: { from, storage: { from: () => ({}) } }, calls };
}
export const has = (c: Call, f: string, k: string, v?: unknown) => c.filters.some(([a, b, x]) => a === f && b === k && (v === undefined || x === v));
