<script lang="ts">
  interface Props {
    size?: number;
    class?: string;
  }
  let { size = 36, class: className = '' }: Props = $props();
</script>

<!-- هم‌نوا app icon: a completion ring (khatm) with a four-point spark and one bead in the gap.
     Same drawing as public/app-icon.svg; colors follow the theme tokens. -->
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
    <linearGradient id="hnBrandBg" x1="5" y1="2" x2="43" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="var(--fox2)" />
      <stop offset="48%" stop-color="var(--brand)" />
      <stop offset="100%" stop-color="var(--brand-hover)" />
    </linearGradient>
  </defs>

  <!-- Squircle badge -->
  <rect x="2" y="2" width="44" height="44" rx="14" fill="url(#hnBrandBg)" />
  <rect x="2.75" y="2.75" width="42.5" height="42.5" rx="13.25" stroke="rgba(255,255,255,0.34)" stroke-width="1.5" />

  <!-- Glass highlight on the top edge -->
  <path d="M8 15C8 10.6 11.6 7 16 7h9" stroke="rgba(255,255,255,0.32)" stroke-width="2" stroke-linecap="round" />

  <!-- Completion ring track -->
  <circle cx="24" cy="25" r="11.5" stroke="rgba(255,255,255,0.26)" stroke-width="2.6" />

  <!-- Active completion arc (270°) -->
  <path
    d="M24 13.5A11.5 11.5 0 1 1 12.5 25"
    stroke="#ffffff"
    stroke-width="3.2"
    stroke-linecap="round"
  />

  <!-- One bead in the open gap -->
  <circle cx="15.87" cy="16.87" r="2.15" fill="#ffffff" />

  <!-- Four-point spark in the center -->
  <path
    d="M24 18.6 25.6 23.4 30.4 25 25.6 26.6 24 31.4 22.4 26.6 17.6 25 22.4 23.4z"
    fill="#ffffff"
  />
</svg>
