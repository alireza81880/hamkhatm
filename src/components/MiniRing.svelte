<script lang="ts">
  interface Props {
    progress: number;
    status?: string;
    size?: number;
  }
  let { progress, status = 'open', size = 56 }: Props = $props();
  const r = 22;
  const c = 2 * Math.PI * r;
  const clamped = $derived(Math.max(0, Math.min(1, progress)));
  const offset = $derived(c * (1 - clamped));
  const stroke = $derived(status === 'completed' ? 'var(--ok)' : status === 'closed' || status === 'cancelled' ? 'var(--mut)' : 'var(--fox)');
</script>

<svg width={size} height={size} viewBox="0 0 56 56" class="shrink-0" aria-hidden="true">
  <circle cx="28" cy="28" {r} fill="none" stroke="var(--line)" stroke-width="4.5" />
  <circle
    cx="28"
    cy="28"
    {r}
    fill="none"
    {stroke}
    stroke-width="4.5"
    stroke-linecap="round"
    stroke-dasharray={c}
    stroke-dashoffset={offset}
    transform="rotate(-90 28 28)"
  />
  <text
    x="28"
    y="32"
    text-anchor="middle"
    fill="var(--txt)"
    font-size="11"
    font-weight="700"
    class="tabular-nums"
  >
    {Math.round(clamped * 100)}%
  </text>
</svg>
