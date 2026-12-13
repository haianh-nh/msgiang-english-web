// The evaluation picture sent to parents over Zalo.
// Portrait, because parents open it on a phone. Comments shrink their font to fit before anything
// is cut; only text that is still too long at the smallest size ends with "…".
import { average, fullScores, SKILLS, TEXT_FIELDS, type Evaluation } from "./derive";

export const FONT_STACK = `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
export const COLORS = {
  page: "#F7F4EF", card: "#FFFFFF", line: "#E8E2D9", ink: "#1E2B45", muted: "#667085",
  accent: "#9E3046", accentDeep: "#7E2337", accentSoft: "#F6ECEE", gold: "#B89155", track: "#EEE8E0",
};

export const W = 1200;            // logical width; drawn at SCALE for a sharp 1800px picture
export const SCALE = 1.5;
export const MIN_H = 1400;      // the comments card hugs short text instead of leaving a blank block
export const MAX_H = 2250;        // ~ phone screen ratio 1:1.9
export const BODY_SIZES = [26, 25, 24, 23, 22, 21, 20, 19, 18];

export type Measure = (text: string, px: number, weight?: number) => number;

export function levelOf(v: number) {
  if (v >= 4.5) return "Rất tốt";
  if (v >= 3.5) return "Tốt";
  if (v >= 2.5) return "Khá";
  if (v >= 1.5) return "Đang tiến bộ";
  return "Cần hỗ trợ thêm";
}

/** Word-wrap; when the text does not fit in maxLines the last line ends with "…". */
export function wrapLines(measure: (s: string) => number, text: string, maxWidth: number, maxLines = Infinity) {
  const lines: string[] = [];
  for (const p of String(text || "").split("\n")) {
    const words = p.split(/\s+/).filter(Boolean);
    if (!words.length) { if (lines.length) lines.push(""); continue; }
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (measure(test) > maxWidth && line) { lines.push(line); line = w; } else line = test;
    }
    lines.push(line);
  }
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  if (lines.length <= maxLines) return lines;
  const out = lines.slice(0, maxLines);
  let last = out[maxLines - 1];
  while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
  out[maxLines - 1] = `${last.trimEnd()}…`;
  return out;
}

export type CommentBlock = { title: string; text: string };
export type FittedComments = { size: number; lineH: number; blocks: { title: string; lines: string[] }[]; height: number; cut: boolean };
export const BLOCK_TITLE_H = 40;
export const BLOCK_GAP = 30;

const blocksHeight = (blocks: { lines: string[] }[], lineH: number) =>
  blocks.reduce((h, b, i) => h + BLOCK_TITLE_H + b.lines.length * lineH + (i ? BLOCK_GAP : 0), 0);

/**
 * Largest body size (26 → 18) at which every comment fits in `available` height.
 * If even 18 is too big, lines are shared out by text length (at least 2 each) and the rest is cut with "…".
 */
export function fitComments(measure: Measure, blocks: CommentBlock[], width: number, available: number): FittedComments {
  for (const size of BODY_SIZES) {
    const lineH = Math.round(size * 1.6);
    const wrapped = blocks.map((b) => ({ title: b.title, lines: wrapLines((t) => measure(t, size), b.text, width) }));
    const height = blocksHeight(wrapped, lineH);
    if (height <= available) return { size, lineH, blocks: wrapped, height, cut: false };
  }
  const size = BODY_SIZES[BODY_SIZES.length - 1], lineH = Math.round(size * 1.6);
  const full = blocks.map((b) => wrapLines((t) => measure(t, size), b.text, width));
  const fixed = blocks.length * BLOCK_TITLE_H + (blocks.length - 1) * BLOCK_GAP;
  let budget = Math.max(blocks.length * 2, Math.floor((available - fixed) / lineH));
  const quota = full.map((l) => Math.min(l.length, 2));
  budget -= quota.reduce((a, b) => a + b, 0);
  // hand out the remaining lines one at a time to the block with the most unshown text
  while (budget > 0) {
    let best = -1, most = 0;
    full.forEach((l, i) => { const left = l.length - quota[i]; if (left > most) { most = left; best = i; } });
    if (best < 0) break;
    quota[best]++; budget--;
  }
  const out = blocks.map((b, i) => ({ title: b.title, lines: wrapLines((t) => measure(t, size), b.text, width, quota[i]) }));
  return { size, lineH, blocks: out, height: blocksHeight(out, lineH), cut: true };
}

/** Name font: 46px, smaller for long names so it stays on one line. */
export function fitSize(measure: Measure, text: string, width: number, max: number, min: number, weight = 700) {
  for (let px = max; px > min; px--) if (measure(text, px, weight) <= width) return px;
  return min;
}

type Ctx = CanvasRenderingContext2D;
type CanvasLike = { width: number; height: number; getContext(type: "2d"): Ctx | null };

// Layout (logical px)
const M = 64;
const CARD_X = M, CARD_W = W - 2 * M, PAD = 40;
const HEAD_Y = 0, STUDENT_Y = 230, STUDENT_H = 196;
const SKILLS_Y = STUDENT_Y + STUDENT_H + 28, ROW_H = 60, SKILLS_H = 104 + SKILLS.length * ROW_H + 18;
const COMMENTS_Y = SKILLS_Y + SKILLS_H + 28, COMMENTS_HEAD = 100, COMMENTS_BOTTOM = 44;
const FOOTER_H = 150;
const TEXT_W = CARD_W - 2 * PAD - 22;

export function commentBlocks(e: Evaluation): CommentBlock[] {
  const filled = TEXT_FIELDS.map(([k, title]) => ({ title, text: String(e[k] || "").trim() })).filter((b) => b.text);
  return filled.length ? filled : [{ title: "Tổng quan", text: "Giáo viên chưa viết nhận xét cho tháng này." }];
}

export function layoutHeight(commentsHeight: number) {
  const natural = COMMENTS_Y + COMMENTS_HEAD + commentsHeight + COMMENTS_BOTTOM + FOOTER_H;
  return Math.min(MAX_H, Math.max(MIN_H, natural));
}
export const COMMENTS_AVAILABLE = MAX_H - COMMENTS_Y - COMMENTS_HEAD - COMMENTS_BOTTOM - FOOTER_H;

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y); ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k); ctx.closePath();
}
function card(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.shadowColor = "rgba(30, 43, 69, 0.06)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
  rr(ctx, x, y, w, h, 26); ctx.fillStyle = COLORS.card; ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 26); ctx.strokeStyle = COLORS.line; ctx.lineWidth = 1.5; ctx.stroke();
}
const font = (px: number, weight = 400) => `${weight} ${px}px ${FONT_STACK}`;
function text(ctx: Ctx, s: string, x: number, y: number, px: number, color: string, weight = 400, align: CanvasTextAlign = "left", spacing = 0) {
  ctx.font = font(px, weight); ctx.fillStyle = color; ctx.textAlign = align;
  const c = ctx as Ctx & { letterSpacing?: string };
  if ("letterSpacing" in c) c.letterSpacing = `${spacing}px`;
  ctx.fillText(s, x, y);
  if ("letterSpacing" in c) c.letterSpacing = "0px";
}

type Logo = CanvasImageSource & { width: number; height: number };
export const LOGO_SRC = "/brand/logo-msgiang.webp";
export const CENTER_PHONE = "0962533505";

export function renderEvaluation(canvas: CanvasLike, e: Evaluation, studentName: string, className: string, monthText: string, logo?: Logo | null) {
  const ctx0 = canvas.getContext("2d");
  if (!ctx0) return false;
  const measure: Measure = (s, px, weight = 400) => { ctx0.font = font(px, weight); return ctx0.measureText(s).width; };
  const fitted = fitComments(measure, commentBlocks(e), TEXT_W, COMMENTS_AVAILABLE);
  const H = layoutHeight(fitted.height);
  canvas.width = W * SCALE; canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.textBaseline = "alphabetic";

  // page
  ctx.fillStyle = COLORS.page; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = COLORS.accent; ctx.fillRect(0, 0, W, 8);

  // header
  if (logo && logo.width > 0) {
    const lh = 114, lw = Math.round((lh * logo.width) / logo.height);
    ctx.drawImage(logo, M - 4, HEAD_Y + 24, lw, lh);
  } else {
    text(ctx, "Ms.Giang English", M, HEAD_Y + 100, 42, COLORS.accent, 800);
  }
  text(ctx, "BÁO CÁO HỌC TẬP", M + 2, HEAD_Y + 180, 24, COLORS.muted, 700, "left", 3);
  text(ctx, monthText, W - M, HEAD_Y + 92, 28, COLORS.ink, 700, "right");
  text(ctx, "Đánh giá định kỳ", W - M, HEAD_Y + 180, 18, COLORS.muted, 500, "right");
  ctx.fillStyle = COLORS.gold; ctx.fillRect(M, HEAD_Y + 200, 56, 3);
  ctx.fillStyle = COLORS.line; ctx.fillRect(M + 64, HEAD_Y + 201, CARD_W - 64, 1);

  // student + average
  const avg = average(e.scores);
  card(ctx, CARD_X, STUDENT_Y, CARD_W, STUDENT_H);
  const ringR = 64, ringX = CARD_X + CARD_W - PAD - ringR, ringY = STUDENT_Y + STUDENT_H / 2;
  const nameW = ringX - ringR - 260 - (CARD_X + PAD);
  text(ctx, "HỌC SINH", CARD_X + PAD, STUDENT_Y + 56, 15, COLORS.muted, 600, "left", 2.5);
  text(ctx, studentName, CARD_X + PAD, STUDENT_Y + 112, fitSize(measure, studentName, nameW, 46, 28), COLORS.ink, 800);
  text(ctx, `Lớp ${className || "–"}`, CARD_X + PAD, STUDENT_Y + 154, 23, COLORS.muted, 500);
  text(ctx, "Điểm trung bình", ringX - ringR - 28, ringY - 8, 17, COLORS.muted, 500, "right");
  text(ctx, levelOf(avg), ringX - ringR - 28, ringY + 30, 28, COLORS.accent, 700, "right");
  ctx.lineCap = "round"; ctx.lineWidth = 12;
  ctx.beginPath(); ctx.arc(ringX, ringY, ringR, 0, Math.PI * 2); ctx.strokeStyle = COLORS.track; ctx.stroke();
  ctx.beginPath(); ctx.arc(ringX, ringY, ringR, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * avg) / 5); ctx.strokeStyle = COLORS.accent; ctx.stroke();
  text(ctx, avg.toFixed(1), ringX, ringY + 12, 38, COLORS.ink, 800, "center");
  text(ctx, "trên 5", ringX, ringY + 36, 14, COLORS.muted, 500, "center");

  // skills
  card(ctx, CARD_X, SKILLS_Y, CARD_W, SKILLS_H);
  text(ctx, "Kỹ năng", CARD_X + PAD, SKILLS_Y + 62, 28, COLORS.ink, 800);
  text(ctx, "Thang điểm 1–5", CARD_X + CARD_W - PAD, SKILLS_Y + 62, 18, COLORS.muted, 500, "right");
  const scores = fullScores(e.scores);
  const trackX = CARD_X + PAD + 190, trackW = CARD_W - 2 * PAD - 190 - 250;
  SKILLS.forEach(([key, label], i) => {
    const v = scores[key];
    const y = SKILLS_Y + 104 + i * ROW_H;
    const mid = y + ROW_H / 2;
    if (i) { ctx.fillStyle = COLORS.line; ctx.fillRect(CARD_X + PAD, y, CARD_W - 2 * PAD, 1); }
    text(ctx, label, CARD_X + PAD, mid + 8, 23, COLORS.ink, 600);
    rr(ctx, trackX, mid - 6, trackW, 12, 6); ctx.fillStyle = COLORS.track; ctx.fill();
    const g = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
    g.addColorStop(0, "#B9556A"); g.addColorStop(1, COLORS.accentDeep);
    rr(ctx, trackX, mid - 6, Math.max(12, (trackW * v) / 5), 12, 6); ctx.fillStyle = g; ctx.fill();
    text(ctx, `${v}/5`, trackX + trackW + 28, mid + 8, 23, COLORS.ink, 700);
    text(ctx, levelOf(v), CARD_X + CARD_W - PAD, mid + 7, 18, COLORS.muted, 500, "right");
  });

  // comments
  const commentsH = H - FOOTER_H - COMMENTS_Y;
  card(ctx, CARD_X, COMMENTS_Y, CARD_W, commentsH);
  text(ctx, "Nhận xét của giáo viên", CARD_X + PAD, COMMENTS_Y + 62, 28, COLORS.ink, 800);
  let y = COMMENTS_Y + COMMENTS_HEAD;
  const bodyX = CARD_X + PAD + 22;
  fitted.blocks.forEach((b, i) => {
    if (i) { y += BLOCK_GAP / 2; ctx.fillStyle = COLORS.line; ctx.fillRect(bodyX, y - 6, TEXT_W, 1); y += BLOCK_GAP / 2; }
    rr(ctx, CARD_X + PAD, y + 4, 5, 24, 2.5); ctx.fillStyle = COLORS.accent; ctx.fill();
    text(ctx, b.title, bodyX, y + 25, 21, COLORS.accent, 700);
    y += BLOCK_TITLE_H;
    b.lines.forEach((line, j) => text(ctx, line, bodyX, y + j * fitted.lineH + fitted.size, fitted.size, "#344054", 400));
    y += b.lines.length * fitted.lineH;
  });

  // footer
  text(ctx, "Ms.Giang English Center", W / 2, H - 92, 19, COLORS.ink, 700, "center");
  text(ctx, `Điện thoại: ${CENTER_PHONE}`, W / 2, H - 63, 18, COLORS.ink, 500, "center");
  text(ctx, "Cảm ơn quý phụ huynh đã đồng hành cùng con.", W / 2, H - 34, 17, COLORS.muted, 400, "center");
  return true;
}

let logoPromise: Promise<HTMLImageElement | null> | null = null;
/** The center logo, loaded once; null if it can't load (the name is written instead). */
function loadLogo() {
  logoPromise ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { logoPromise = null; resolve(null); };
    img.src = LOGO_SRC;
  });
  return logoPromise;
}

export async function drawEvaluationImage(e: Evaluation, studentName: string, className: string, monthText: string): Promise<string> {
  const logo = await loadLogo();
  const c = document.createElement("canvas");
  return renderEvaluation(c, e, studentName, className, monthText, logo) ? c.toDataURL("image/png") : "";
}

export { copyImage } from "@/lib/client/copy-image";
