<script lang="ts">
  import { store } from '../lib/store.svelte';
  import Icon from './Icon.svelte';

  const tabs = [
    { name: 'home' as const, label: 'خانه', icon: 'home' },
    { name: 'templates' as const, label: 'قالب‌ها', icon: 'plus' },
    { name: 'me' as const, label: 'داشبورد من', icon: 'user' }
  ];

  const current = $derived(store.route.name);
</script>

<nav
  class="fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-md"
  style="
    background: color-mix(in srgb, var(--bg2) 92%, transparent);
    border-color: var(--line);
    padding-bottom: max(8px, calc(var(--safe-bottom) - 8px));
  "
  aria-label="ناوبری اصلی"
>
  <div class="max-w-lg mx-auto grid grid-cols-3 h-14">
    {#each tabs as tab}
      <button
        type="button"
        class="flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors cursor-pointer bg-transparent border-0"
        style="color: {current === tab.name ? 'var(--fox)' : 'var(--mut)'};"
        onclick={() => store.goTab(tab.name)}
      >
        <Icon name={tab.icon} size={20} />
        <span>{tab.label}</span>
      </button>
    {/each}
  </div>
</nav>
