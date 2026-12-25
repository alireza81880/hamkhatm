<script lang="ts">
  import { store } from '../lib/store.svelte';
  import Icon from './Icon.svelte';

  const tabs = [
    { name: 'home' as const, label: 'خانه', icon: 'home' },
    { name: 'explore' as const, label: 'اکسپلور', icon: 'compass' },
    { name: 'templates' as const, label: 'ساخت ختم', icon: 'plus' },
    { name: 'me' as const, label: 'داشبورد', icon: 'user' }
  ];

  const current = $derived(store.route.name);
</script>

<nav class="bottom-nav fixed bottom-0 left-0 right-0 z-40" aria-label="ناوبری اصلی">
  <div class="max-w-lg mx-auto grid grid-cols-4 h-15">
    {#each tabs as tab}
      <button
        type="button"
        class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer bg-transparent border-0"
        aria-current={current === tab.name ? 'page' : undefined}
        onclick={() => store.goTab(tab.name)}
      >
        <Icon name={tab.icon} size={20} />
        <span>{tab.label}</span>
      </button>
    {/each}
  </div>
</nav>
