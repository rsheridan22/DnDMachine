// The signs of a fight on top of the tokens: whose turn it is, hit points, and who is defeated, hidden or still to come.
import type { MapToken } from '@dnd/core';
import type { Mark } from '../shared/screen.ts';

export function drawMarks(
  ctx: CanvasRenderingContext2D,
  tokens: MapToken[],
  px: number,
  marks: Record<string, Mark>,
  turn?: string | null,
): void {
  for (const t of tokens) {
    const m = marks[t.id];
    if (!m && turn !== t.id) continue;
    const r = (t.size * px) / 2;
    const [cx, cy] = [t.x * px + r, t.y * px + r];
    ctx.save();
    if (m?.soon || m?.dead) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.94, 0, 7);
      ctx.fillStyle = 'rgba(29,23,32,.68)';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.fillStyle = '#fff';
      if (m.dead) {
        ctx.lineWidth = Math.max(2.5, px * 0.08);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (const s of [-1, 1]) {
          ctx.moveTo(cx - r * 0.42, cy - r * 0.42 * s);
          ctx.lineTo(cx + r * 0.42, cy + r * 0.42 * s);
        }
        ctx.stroke();
      } else {
        ctx.font = `800 ${Math.max(10, r * 0.7)}px 'Alegreya Sans', Candara, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`R${m.soon}`, cx, cy + 1);
      }
    } else if (m?.part !== undefined) {
      // A bar across the top of the token.
      const h = Math.max(4, px * 0.1);
      const w = r * 1.6;
      const [bx, by] = [cx - w / 2, cy - r + h * 0.5];
      ctx.fillStyle = '#1d1720';
      ctx.fillRect(bx - 1.5, by - 1.5, w + 3, h + 3);
      ctx.fillStyle = m.part > 0.5 ? '#4fc06a' : m.part > 0 ? '#f0a02c' : '#d8412f';
      ctx.fillRect(bx, by, w * m.part, h);
    }
    if (turn === t.id)
      for (const [c, w] of [
        ['#1d1720', 7],
        ['#fff', 3],
      ] as const) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 3, 0, 7);
        ctx.lineWidth = w;
        ctx.strokeStyle = c;
        ctx.stroke();
      }
    if (m?.hidden) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1, 0, 7);
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#f2c230';
      ctx.stroke();
    }
    ctx.restore();
  }
}
