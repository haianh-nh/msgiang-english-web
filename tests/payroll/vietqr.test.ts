import { describe, expect, it } from "vitest";
import { crc16, transferNote, vietqrPayload, VN_BANKS } from "@/lib/vietqr";

describe("VietQR", () => {
  it("CRC-16/CCITT-FALSE matches the standard check value", () => {
    expect(crc16("123456789")).toBe("29B1");
  });

  it("builds a dynamic NAPAS VietQR payload with amount and note, ending in its own CRC", () => {
    const p = vietqrPayload({ bin: "970407", account: "4246388338", amount: 1280000, note: "HP T12 PHUONG ANH" });
    expect(p.startsWith("000201010212")).toBe(true);
    // Merchant account info: NAPAS GUID, bank BIN + account, transfer-to-account service
    expect(p).toContain("38540010A00000072701240006970407011042463883380208QRIBFTTA");
    expect(p).toContain("5303704");
    expect(p).toContain("54071280000");
    expect(p).toContain("5802VN");
    expect(p).toContain("62210817HP T12 PHUONG ANH");
    expect(p.slice(-8, -4)).toBe("6304");
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });

  it("without an amount it is a static code", () => {
    const p = vietqrPayload({ bin: "970436", account: "0123456789" });
    expect(p.startsWith("000201010211")).toBe(true);
    expect(p).not.toContain("5407");
  });

  it("transfer note: no accents, upper case, safe characters, at most 25", () => {
    expect(transferNote("Nguyễn Phương Anh", "2026-12")).toBe("HP T12 NGUYEN PHUONG ANH");
    expect(transferNote("Đỗ Thị Minh Hồng Nhung", "2026-01").length).toBeLessThanOrEqual(25);
    expect(transferNote("Đỗ Thị Minh Hồng Nhung", "2026-01")).toBe("HP T1 THI MINH HONG NHUNG");
    expect(transferNote("An (Bin) #2", "2026-12")).toBe("HP T12 AN BIN 2");
  });

  it("knows the center's bank", () => {
    expect(VN_BANKS.find((b) => b.bin === "970407")?.name).toBe("Techcombank");
  });
});
