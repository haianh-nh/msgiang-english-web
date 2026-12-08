import QRCode from "qrcode";

export type QrCardInput = {
  payload: string; amount: number; note: string;
  bankName: string; account: string; holder: string;
  studentName: string; monthText: string; centerName: string;
};

const W = 720, H = 1010, QR = 440;
const INK = "#1d2939", MUTED = "#667085", ACCENT = "#0f6e56", LINE = "#e4e7ec";
const money = (n: number) => `${Math.round(n).toLocaleString("vi-VN").replace(/,/g, ".")}đ`;

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, weight = 400, align: CanvasTextAlign = "left") {
  ctx.font = `${weight} ${size}px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}

/** A picture parents can scan in any bank app: the QR plus the same details written out. */
export async function drawTuitionQr(d: QrCardInput): Promise<string> {
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, d.payload, { errorCorrectionLevel: "M", margin: 2, width: QR, color: { dark: "#101828", light: "#ffffff" } });
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = ACCENT; ctx.fillRect(0, 0, W, 10);

  text(ctx, d.centerName, W / 2, 70, 30, INK, 800, "center");
  text(ctx, `Học phí ${d.monthText} · ${d.studentName}`, W / 2, 112, 22, MUTED, 500, "center");
  ctx.drawImage(qr, (W - QR) / 2, 140);
  text(ctx, money(d.amount), W / 2, 640, 46, ACCENT, 800, "center");
  text(ctx, "Quét mã bằng ứng dụng ngân hàng: số tiền và nội dung đã điền sẵn.", W / 2, 678, 17, MUTED, 400, "center");

  ctx.fillStyle = LINE; ctx.fillRect(60, 712, W - 120, 1);
  const rows: [string, string][] = [["Ngân hàng", d.bankName], ["Số tài khoản", d.account], ["Chủ tài khoản", d.holder], ["Nội dung", d.note]];
  rows.forEach(([k, v], i) => {
    const y = 770 + i * 64;
    text(ctx, k, 60, y, 20, MUTED, 400);
    text(ctx, v, W - 60, y, 24, INK, 700, "right");
  });
  return c.toDataURL("image/png");
}
