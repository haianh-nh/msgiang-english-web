// The evaluation picture sent to parents (same layout as the old canvas image).
import { average, fullScores, SKILLS, TEXT_FIELDS, type Evaluation } from "./derive";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, stroke = "") {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

/** Word-wrap; when the text does not fit in maxLines the last line ends with "…" (it used to be cut silently). */
export function wrapLines(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number) {
  const lines: string[] = [];
  for (const p of String(text || "").split("\n")) {
    const words = p.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(""); continue; }
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (measure(test) > maxWidth && line) { lines.push(line); line = w; } else line = test;
    }
    lines.push(line);
  }
  if (lines.length <= maxLines) return lines;
  const out = lines.slice(0, maxLines);
  let last = out[maxLines - 1];
  while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
  out[maxLines - 1] = `${last.trimEnd()}…`;
  return out;
}

export function drawEvaluationImage(e: Evaluation, studentName: string, className: string, monthText: string): string {
  const c = document.createElement("canvas");
  c.width = 1800; c.height = 1350;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  const font = (w: string, px: number) => `${w} ${px}px "Be Vietnam Pro", Arial, sans-serif`;
  const grad = ctx.createLinearGradient(0, 0, 1800, 1350);
  grad.addColorStop(0, "#fff5f7"); grad.addColorStop(1, "#ffffff");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, c.width, c.height);
  roundRect(ctx, 28, 28, 1744, 1294, 34, "#ffffff", "#fecdd3");

  ctx.fillStyle = "#be123c"; ctx.font = font("bold", 52); ctx.fillText("Ms.Giang English", 72, 96);
  ctx.fillStyle = "#fb7185"; ctx.font = font("normal", 26); ctx.fillText("Đánh giá học sinh", 74, 136);
  roundRect(ctx, 1360, 58, 320, 58, 24, "#fff1f2", "#fecdd3");
  ctx.fillStyle = "#9f1239"; ctx.font = font("bold", 28); ctx.textAlign = "center"; ctx.fillText(monthText, 1520, 97); ctx.textAlign = "left";

  const avg = average(e.scores);
  roundRect(ctx, 60, 174, 1680, 116, 26, "#fff7f8", "#fecdd3");
  ctx.fillStyle = "#111827"; ctx.font = font("bold", 38); ctx.fillText(studentName, 92, 234);
  ctx.fillStyle = "#6b7280"; ctx.font = font("normal", 25);
  ctx.fillText(`Lớp: ${className || "-"}`, 92, 268);
  ctx.fillText(`Điểm trung bình: ${avg.toFixed(1)}/5`, 820, 258);

  const L = { x: 60, y: 330, w: 620, h: 900 }, R = { x: 710, y: 330, w: 1030, h: 900 };
  roundRect(ctx, L.x, L.y, L.w, L.h, 28, "#ffffff", "#fecdd3");
  roundRect(ctx, R.x, R.y, R.w, R.h, 28, "#ffffff", "#fecdd3");
  ctx.fillStyle = "#111827"; ctx.font = font("bold", 30); ctx.fillText("Biểu đồ kỹ năng", L.x + 30, L.y + 48);
  ctx.fillStyle = "#64748b"; ctx.font = font("normal", 20); ctx.fillText("Thang điểm 1–5: 1 cần hỗ trợ thêm, 5 rất tốt", L.x + 30, L.y + 80);

  const scores = fullScores(e.scores);
  const chartX = L.x + 35, chartY = L.y + 154, trackH = 365, gap = 13, barW = 68;
  SKILLS.forEach(([key, label], i) => {
    const v = scores[key];
    const x = chartX + i * (barW + gap);
    roundRect(ctx, x, chartY, barW, trackH, 34, "#fce7ef");
    const fillH = Math.max(12, trackH * (v / 5));
    roundRect(ctx, x, chartY + trackH - fillH, barW, fillH, 34, "#e11d48");
    ctx.textAlign = "center";
    ctx.fillStyle = "#be123c"; ctx.font = font("bold", 22); ctx.fillText(`${v}/5`, x + barW / 2, chartY + trackH + 34);
    ctx.fillStyle = "#475569"; ctx.font = font("bold", 18);
    label.split(" ").forEach((part, j) => ctx.fillText(part, x + barW / 2, chartY + trackH + 62 + j * 21));
  });
  ctx.textAlign = "left";
  roundRect(ctx, L.x + 34, L.y + 710, L.w - 68, 140, 24, "#fff1f2", "#fecdd3");
  ctx.fillStyle = "#9f1239"; ctx.font = font("bold", 30); ctx.fillText("Tổng quan điểm số", L.x + 50, L.y + 760);
  ctx.fillStyle = "#e11d48"; ctx.font = font("bold", 68); ctx.fillText(`${avg.toFixed(1)}/5`, L.x + 50, L.y + 836);

  ctx.fillStyle = "#111827"; ctx.font = font("bold", 30); ctx.fillText("Nhận xét giáo viên", R.x + 26, R.y + 48);
  let sy = R.y + 82;
  const boxH = 192, boxGap = 12;
  for (const [key, title] of TEXT_FIELDS) {
    roundRect(ctx, R.x + 20, sy, R.w - 40, boxH, 22, "#fff7f8", "#fecdd3");
    ctx.fillStyle = "#111827"; ctx.font = font("bold", 24); ctx.fillText(title, R.x + 44, sy + 38);
    ctx.fillStyle = "#374151"; ctx.font = font("normal", 21);
    wrapLines((t) => ctx.measureText(t).width, e[key] || "Chưa có nhận xét.", R.w - 88, 5)
      .forEach((line, i) => ctx.fillText(line, R.x + 44, sy + 72 + i * 26));
    sy += boxH + boxGap;
  }
  return c.toDataURL("image/png");
}
