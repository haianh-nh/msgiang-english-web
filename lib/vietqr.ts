/**
 * VietQR (NAPAS, EMVCo) bank-transfer codes, built locally: no outside service, no fee.
 * A dynamic code carries the amount and the transfer note, so the parent's bank app fills them in.
 */

/** Common Vietnamese banks and their NAPAS BIN (from the VietQR bank list). */
export const VN_BANKS: { bin: string; name: string }[] = [
  { bin: "970407", name: "Techcombank" }, { bin: "970436", name: "Vietcombank" }, { bin: "970415", name: "VietinBank" },
  { bin: "970418", name: "BIDV" }, { bin: "970405", name: "Agribank" }, { bin: "970422", name: "MB Bank" },
  { bin: "970416", name: "ACB" }, { bin: "970432", name: "VPBank" }, { bin: "970423", name: "TPBank" },
  { bin: "970403", name: "Sacombank" }, { bin: "970437", name: "HDBank" }, { bin: "970441", name: "VIB" },
  { bin: "970443", name: "SHB" }, { bin: "970431", name: "Eximbank" }, { bin: "970426", name: "MSB" },
  { bin: "970448", name: "OCB" }, { bin: "970440", name: "SeABank" }, { bin: "970449", name: "LPBank" },
  { bin: "970428", name: "Nam A Bank" }, { bin: "970409", name: "Bac A Bank" }, { bin: "970425", name: "ABBANK" },
  { bin: "970427", name: "VietABank" }, { bin: "970412", name: "PVcomBank" }, { bin: "970419", name: "NCB" },
  { bin: "970452", name: "KienLongBank" }, { bin: "970454", name: "Bản Việt" }, { bin: "970438", name: "BaoVietBank" },
  { bin: "970433", name: "VietBank" }, { bin: "970424", name: "Shinhan Bank" }, { bin: "546034", name: "CAKE" },
  { bin: "963388", name: "Timo" },
];

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as 4 upper-case hex digits. */
export function crc16(s: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(s)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** The text encoded in the QR. Static (no amount) or dynamic (amount and note). */
export function vietqrPayload({ bin, account, amount, note }: { bin: string; account: string; amount?: number; note?: string }): string {
  const merchant = tlv("00", "A000000727") + tlv("01", tlv("00", bin) + tlv("01", account)) + tlv("02", "QRIBFTTA");
  const dynamic = !!amount && amount > 0;
  let p = tlv("00", "01") + tlv("01", dynamic ? "12" : "11") + tlv("38", merchant) + tlv("53", "704");
  if (dynamic) p += tlv("54", String(Math.round(amount!)));
  p += tlv("58", "VN");
  if (note) p += tlv("62", tlv("08", note));
  p += "6304";
  return p + crc16(p);
}

const NOTE_MAX = 25;
/** Upper-case ASCII without accents; only letters, digits and spaces (what every bank app accepts). */
export const asciiUpper = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** "HP T12 NGUYEN PHUONG ANH": tuition + month + name, dropping family names first to fit 25 characters. */
export function transferNote(studentName: string, monthKey: string): string {
  const base = `HP T${Number(monthKey.slice(5, 7))}`;
  const words = asciiUpper(studentName).split(" ").filter(Boolean);
  while (words.length > 1 && `${base} ${words.join(" ")}`.length > NOTE_MAX) words.shift();
  return `${base} ${words.join(" ")}`.trim().slice(0, NOTE_MAX).trim();
}
