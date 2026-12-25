<script lang="ts">
  import type { Part } from '../lib/api';
  import { formatPercent, formatFaNumber } from '../lib/format';

  interface Props {
    progress: number;
    doneCount: number;
    targetCount: number;
    unit: string;
    parts?: Part[];
    mode: 'quran30' | 'count' | 'custom_slots';
    size?: number;
    completed?: boolean;
  }

  let {
    progress,
    doneCount,
    targetCount,
    unit,
    parts = [],
    mode,
    size = 240,
    completed = false
  }: Props = $props();

  const r = 104;
  const cx = 130;
  const cy = 130;
  const circumference = 2 * Math.PI * r;
  const clamped = $derived(Math.max(0, Math.min(1, progress)));
  const dashOffset = $derived(circumference * (1 - clamped));

  const ticks = $derived.by(() => {
    if (mode === 'count' || parts.length === 0) return [];
    const total = parts.length;
    const outerR = 122;
    const innerR = 114;
    return parts.map((p, i) => {
      const angle = ((i / total) * 360 - 90) * (Math.PI / 180);
      const x1 = cx + innerR * Math.cos(angle);
      const y1 = cy + innerR * Math.sin(angle);
      const x2 = cx + outerR * Math.cos(angle);
      const y2 = cy + outerR * Math.sin(angle);
      const color = p.status === 'done' ? 'var(--ok)' : p.status === 'claimed' ? 'var(--fox)' : 'var(--line)';
      return { x1, y1, x2, y2, color, id: p.id };
    });
  });
</script>

<div
  class={["relative inline-flex items-center justify-center rounded-full", !completed && clamped > 0 && "fox-glow"]}
  style="width: {size}px; height: {size}px;"
  role="progressbar"
  aria-valuenow={Math.round(clamped * 100)}
  aria-valuemin="0"
  aria-valuemax="100"
  aria-label="پیشرفت ختم"
>
  <svg viewBox="0 0 260 260" class="w-full h-full">
    <defs>
      <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color={completed ? 'var(--ok)' : 'var(--brand)'} />
        <stop offset="100%" stop-color={completed ? 'var(--ok)' : 'var(--brand-hover)'} />
      </linearGradient>
    </defs>

    <!-- Background track -->
    <circle
      {cx}
      {cy}
      {r}
      fill="none"
      stroke="var(--line)"
      stroke-width="10"
      opacity="0.7"
    />

    <!-- Progress arc -->
    <circle
      {cx}
      {cy}
      {r}
      fill="none"
      stroke="url(#ringGrad)"
      stroke-width="10"
      stroke-linecap="round"
      stroke-dasharray={circumference}
      stroke-dashoffset={dashOffset}
      transform="rotate(-90 {cx} {cy})"
      style="transition: stroke-dashoffset 400ms cubic-bezier(.2,.8,.2,1);"
    />

    <!-- Slot ticks (30 ticks for Quran or N ticks for custom_slots) -->
    {#each ticks as t (t.id)}
      <line
        x1={t.x1}
        y1={t.y1}
        x2={t.x2}
        y2={t.y2}
        stroke={t.color}
        stroke-width="3"
        stroke-linecap="round"
        style="transition: stroke 200ms ease;"
      />
    {/each}
  </svg>

  <div class="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
    <span
      class="text-3xl sm:text-4xl font-bold tabular-nums tracking-tight"
      style="color: {completed ? 'var(--ok)' : 'var(--txt)'};"
    >
      {formatPercent(clamped)}
    </span>
    <span class="text-xs sm:text-sm mt-1 tabular-nums" style="color: var(--mut);">
      {formatFaNumber(doneCount)} از {formatFaNumber(targetCount)} {unit}
    </span>
    {#if completed}
      <span class="pill pill-ok mt-2">تکمیل شد</span>
    {/if}
  </div>
</div>
