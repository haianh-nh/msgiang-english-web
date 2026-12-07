"use client";

import type { PayrollRow } from "./derive";

/** Reimbursements: staff submit, Admin approves (Task 7). */
export function ReimbursementPanel(_: { admin: boolean; month: string; onChanged: (m: string) => void }) {
  return null;
}

/** Close / transfer / paid (Task 8). */
export function PayrollActions(_: { row: PayrollRow; month: string; onDone: (m: string) => void }) {
  return null;
}
