import { formatJalali } from '../../shared/temporal';
import { getWebApp } from './eitaa';

export interface ShareCardLine {
  label: string;
  value: string;
}

export interface ShareCardOptions {
  kind: 'gift' | 'certificate' | 'recap';
  badge?: string;
  title: string;
  subtitle?: string;
  lines: ShareCardLine[];
  footer?: string;
  dateSec?: number;
}

const CARD_W = 900;
const CARD_H = 1200;
const FONT = '"Vazirmatn", "Segoe UI", Tahoma, sans-serif';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function drawPill(ctx: CanvasRenderingContext2D, text: string, leftX: number, y: number) {
  ctx.save();
  ctx.font = `700 24px ${FONT}`;
  const w = ctx.measureText(text).width + 44;
  const h = 50;
  roundRect(ctx, leftX, y, w, h, 25);
  ctx.fillStyle = 'rgba(46, 242, 176, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(46, 242, 176, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#9bffd8';
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, leftX + w / 2, y + h / 2 + 1);
  ctx.restore();
  return w;
}

function drawCard(ctx: CanvasRenderingContext2D, options: ShareCardOptions) {
  const w = CARD_W;
  const h = CARD_H;

  // Base gradient
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#07130e');
  bg.addColorStop(0.48, '#0a2318');
  bg.addColorStop(1, '#06100c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Aurora glows
  const glow1 = ctx.createRadialGradient(w * 0.86, h * 0.08, 0, w * 0.86, h * 0.08, w * 0.7);
  glow1.addColorStop(0, 'rgba(46, 242, 176, 0.32)');
  glow1.addColorStop(1, 'rgba(46, 242, 176, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  const glow2 = ctx.createRadialGradient(w * 0.08, h * 0.94, 0, w * 0.08, h * 0.94, w * 0.62);
  glow2.addColorStop(0, 'rgba(69, 182, 255, 0.18)');
  glow2.addColorStop(1, 'rgba(69, 182, 255, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);

  // Dot grid
  ctx.save();
  ctx.fillStyle = 'rgba(203, 255, 224, 0.08)';
  for (let x = 24; x < w; x += 32) {
    for (let y = 24; y < h; y += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Outer glass frame
  const pad = 56;
  roundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 44);
  ctx.fillStyle = 'rgba(13, 31, 23, 0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(46, 242, 176, 0.36)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Inner hairline
  roundRect(ctx, pad + 16, pad + 16, w - (pad + 16) * 2, h - (pad + 16) * 2, 32);
  ctx.strokeStyle = 'rgba(203, 255, 224, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const right = w - pad - 56;
  const innerW = w - (pad + 56) * 2;

  // Brand header
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';

  // Small brand emblem
  const emblemX = right - 32;
  const emblemY = pad + 82;
  const emblemGrad = ctx.createLinearGradient(emblemX - 32, emblemY - 32, emblemX + 32, emblemY + 32);
  emblemGrad.addColorStop(0, '#36b980');
  emblemGrad.addColorStop(0.55, '#2ef2b0');
  emblemGrad.addColorStop(1, '#73ffd0');
  ctx.beginPath();
  ctx.arc(emblemX, emblemY, 32, 0, Math.PI * 2);
  ctx.fillStyle = emblemGrad;
  ctx.shadowColor = 'rgba(46, 242, 176, 0.65)';
  ctx.shadowBlur = 28;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(emblemX, emblemY, 20, -Math.PI * 0.35, Math.PI * 0.55);
  ctx.stroke();

  ctx.font = `800 40px ${FONT}`;
  ctx.fillStyle = '#effaf2';
  ctx.fillText('هم‌نوا', emblemX - 50, emblemY + 2);

  ctx.font = `500 22px ${FONT}`;
  ctx.fillStyle = 'rgba(211, 231, 218, 0.7)';
  ctx.fillText('ختم و ذکر گروهی', emblemX - 50, emblemY + 40);

  const badgeText = options.badge ?? (options.kind === 'gift' ? 'هدیهٔ جزء' : options.kind === 'certificate' ? 'گواهی تکمیل' : 'مرور معنوی');
  drawPill(ctx, badgeText, pad + 56, pad + 56);

  // Decorative divider
  ctx.strokeStyle = 'rgba(46, 242, 176, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad + 56, pad + 156);
  ctx.lineTo(w - pad - 56, pad + 156);
  ctx.stroke();

  // Emoji/glyph
  const glyph = options.kind === 'gift' ? '🎁' : options.kind === 'certificate' ? '📜' : '📿';
  ctx.font = `700 96px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(glyph, w / 2, pad + 262);

  // Title
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2fff8';
  ctx.font = `800 50px ${FONT}`;
  ctx.shadowColor = 'rgba(46, 242, 176, 0.45)';
  ctx.shadowBlur = 22;
  const titleLines = wrapLines(ctx, options.title, innerW);
  let y = pad + 350;
  for (const line of titleLines) {
    ctx.fillText(line, w / 2, y);
    y += 64;
  }
  ctx.shadowBlur = 0;

  if (options.subtitle) {
    ctx.font = `500 27px ${FONT}`;
    ctx.fillStyle = 'rgba(211, 231, 218, 0.8)';
    const subLines = wrapLines(ctx, options.subtitle, innerW);
    let subY = y - 8;
    for (const line of subLines) {
      ctx.fillText(line, w / 2, subY);
      subY += 40;
    }
  }

  // Detail rows (fixed area so the footer never overlaps)
  const rowH = 72;
  const gap = 12;
  const maxRows = Math.min(options.lines.length, 4);
  const rowsHeight = maxRows * rowH + Math.max(0, maxRows - 1) * gap;
  const boxTop = pad + 572;
  roundRect(ctx, pad + 56, boxTop, innerW, rowsHeight + 28, 28);
  ctx.fillStyle = 'rgba(46, 242, 176, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(46, 242, 176, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  for (let i = 0; i < maxRows; i += 1) {
    const item = options.lines[i];
    const rowCenter = boxTop + 14 + i * (rowH + gap) + rowH / 2;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(203, 255, 224, 0.08)';
      ctx.beginPath();
      ctx.moveTo(pad + 84, boxTop + 14 + i * (rowH + gap) - gap / 2);
      ctx.lineTo(w - pad - 84, boxTop + 14 + i * (rowH + gap) - gap / 2);
      ctx.stroke();
    }
    ctx.textAlign = 'right';
    ctx.font = `600 24px ${FONT}`;
    ctx.fillStyle = 'rgba(211, 231, 218, 0.68)';
    ctx.fillText(item.label, w - pad - 88, rowCenter + 8);

    ctx.textAlign = 'left';
    ctx.font = `800 29px ${FONT}`;
    ctx.fillStyle = '#9bffd8';
    const value = item.value.length > 30 ? `${item.value.slice(0, 29)}…` : item.value;
    ctx.fillText(value, pad + 88, rowCenter + 8);
  }

  // Footer
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.font = `600 23px ${FONT}`;
  ctx.fillStyle = 'rgba(211, 231, 218, 0.66)';
  ctx.fillText(options.footer ?? 'هم‌نوا — ختم و ذکر گروهی', right, h - pad - 88);

  ctx.font = `500 21px ${FONT}`;
  ctx.fillStyle = 'rgba(211, 231, 218, 0.5)';
  ctx.fillText(formatJalali(options.dateSec ?? Math.floor(Date.now() / 1000)), right, h - pad - 48);

  // Bottom decorative leaf
  ctx.font = `700 34px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9bffd8';
  ctx.fillText('🌿', pad + 64, h - pad - 64);

  ctx.restore();
}

export async function renderShareCard(options: ShareCardOptions): Promise<HTMLCanvasElement> {
  try {
    await document.fonts?.ready;
  } catch { /* ignore */ }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported');
  drawCard(ctx, options);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Unable to export canvas'));
    }, 'image/png');
  });
}

export function downloadCard(canvas: HTMLCanvasElement, fileName: string): void {
  const wa = getWebApp() as (ReturnType<typeof getWebApp> & {
    downloadFile?: (params: { url: string; file_name?: string }) => void;
  }) | null;
  if (wa?.downloadFile) {
    try {
      wa.downloadFile({ url: canvas.toDataURL('image/png'), file_name: fileName });
      return;
    } catch {
      // Fall back to the browser download below
    }
  }
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function shareCard(
  canvas: HTMLCanvasElement,
  payload: { fileName: string; title: string; text: string; url?: string }
): Promise<'shared' | 'copied' | 'failed'> {
  const blob = await canvasToBlob(canvas);
  const file = new File([blob], payload.fileName, { type: 'image/png' });

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data: ShareData) => Promise<void>;
  };

  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: payload.title, text: payload.text, url: payload.url });
      return 'shared';
    } catch {
      // User cancelled or sharing unsupported; try text share below
    }
  }

  if (nav.share) {
    try {
      await nav.share({ title: payload.title, text: payload.text, url: payload.url });
      return 'shared';
    } catch {
      // fall through to clipboard
    }
  }

  const combined = payload.url ? `${payload.text}\n${payload.url}` : payload.text;
  try {
    await navigator.clipboard.writeText(combined);
    return 'copied';
  } catch {
    return 'failed';
  }
}
