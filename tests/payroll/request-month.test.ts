import { describe, expect, it } from "vitest";
import { requestMonth } from "@/lib/payroll/request-month";

describe("which payroll month a ứng tiền request shows in", () => {
  it("approved: the month it was added to", () => {
    expect(requestMonth({ status: "approved", payrollMonth: "2026-11", createdAt: "2026-12-05T01:00:00Z" }, "2026-12")).toBe("2026-11");
  });
  it("pending: the earliest open month, where it would go if approved now", () => {
    expect(requestMonth({ status: "pending", payrollMonth: "", createdAt: "2026-12-05T01:00:00Z" }, "2026-11")).toBe("2026-11");
  });
  it("rejected: the Vietnam month it was rejected in", () => {
    expect(requestMonth({ status: "rejected", payrollMonth: "", createdAt: "2026-11-20T01:00:00Z", decidedAt: "2026-11-30T18:00:00Z" }, "2026-11")).toBe("2026-12");
  });
});
