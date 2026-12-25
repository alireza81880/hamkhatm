<script lang="ts">
  interface Props {
    size?: number;
    class?: string;
  }
  let { size = 36, class: className = '' }: Props = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 48 48"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  class={className}
  aria-hidden="true"
>
  <defs>
    <linearGradient id="hnBg" x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="var(--fox2)" />
      <stop offset="55%" stop-color="var(--brand)" />
      <stop offset="100%" stop-color="var(--brand-hover)" />
    </linearGradient>
    <linearGradient id="hnArc" x1="12" y1="12" x2="36" y2="36" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F2FFF8" />
      <stop offset="100%" stop-color="#D3F9E6" />
    </linearGradient>
  </defs>

  <!-- Soft rounded squircle badge -->
  <rect x="2" y="2" width="44" height="44" rx="14" fill="url(#hnBg)" />
  <rect x="2.75" y="2.75" width="42.5" height="42.5" rx="13.25" stroke="rgba(255,255,255,0.32)" stroke-width="1.5" />

  <!-- Subtle outer completion track -->
  <circle cx="24" cy="24" r="12.5" stroke="rgba(255,255,255,0.28)" stroke-width="2.4" />

  <!-- Active geometric collective arc -->
  <path
    d="M24 11.5A12.5 12.5 0 0 1 36.2 26.8"
    stroke="url(#hnArc)"
    stroke-width="2.8"
    stroke-linecap="round"
  />
  <path
    d="M24 36.5A12.5 12.5 0 0 1 11.8 21.2"
    stroke="url(#hnArc)"
    stroke-width="2.8"
    stroke-linecap="round"
    opacity="0.88"
  />

  <!-- Center minimalist crescent + node (collective unity) -->
  <path
    d="M24 17.5L26.2 21.8L30.5 24L26.2 26.2L24 30.5L21.8 26.2L17.5 24L21.8 21.8L24 17.5Z"
    fill="#F2FFF8"
  />
  <circle cx="24" cy="24" r="2.2" fill="var(--brand)" />
</svg>
