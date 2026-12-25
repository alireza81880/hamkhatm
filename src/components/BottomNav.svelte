<script lang="ts">
  import { onMount } from 'svelte';
  import { store } from '../lib/store.svelte';
  import Icon from './Icon.svelte';

  const tabs = [
    { name: 'home' as const, label: 'خانه', icon: 'home' },
    { name: 'explore' as const, label: 'اکسپلور', icon: 'compass' },
    { name: 'templates' as const, label: 'ساخت ختم', icon: 'plus' },
    { name: 'me' as const, label: 'داشبورد', icon: 'user' }
  ];

  const current = $derived(store.route.name);

  let dockEl = $state<HTMLElement | undefined>(undefined);
  let lensReady = $state(false);
  let pressed = $state(false);
  let lensX = $state(0);
  let lensWidth = $state(0);

  const tabEls: Record<string, HTMLButtonElement> = {};

  function trackTab(name: string) {
    return (node: HTMLButtonElement) => {
      tabEls[name] = node;
      return () => {
        delete tabEls[name];
      };
    };
  }

  function measure() {
    const el = tabEls[current];
    if (!el) return;
    lensX = el.offsetLeft;
    lensWidth = el.offsetWidth;
    lensReady = true;
  }

  // Re-measure whenever the active route changes (after the DOM reflects it).
  $effect(() => {
    current;
    requestAnimationFrame(measure);
  });

  onMount(() => {
    measure();
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    const observer = typeof ResizeObserver !== 'undefined' && dockEl ? new ResizeObserver(onResize) : null;
    if (observer && dockEl) observer.observe(dockEl);
    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  });

  function onPointerMove(e: PointerEvent) {
    if (!dockEl || e.pointerType === 'touch') return;
    const rect = dockEl.getBoundingClientRect();
    dockEl.style.setProperty('--dock-x', `${e.clientX - rect.left}px`);
    dockEl.style.setProperty('--dock-y', `${e.clientY - rect.top}px`);
  }
</script>

<nav
  bind:this={dockEl}
  class={['liquid-dock', pressed && 'is-pressed']}
  aria-label="ناوبری اصلی"
  onpointerdown={() => (pressed = true)}
  onpointerup={() => (pressed = false)}
  onpointercancel={() => (pressed = false)}
  onpointerleave={() => (pressed = false)}
  onpointermove={onPointerMove}
>
  <span
    class={['liquid-dock__lens', lensReady && 'is-ready', pressed && 'is-pressed']}
    style="--lens-x: {lensX}px; --lens-width: {lensWidth}px;"
    aria-hidden="true"
  ></span>

  {#each tabs as tab}
    <button
      type="button"
      class="liquid-dock__tab"
      {@attach trackTab(tab.name)}
      aria-current={current === tab.name ? 'page' : undefined}
      onclick={() => store.goTab(tab.name)}
    >
      <Icon name={tab.icon} size={22} filled={current === tab.name} />
      <span class="liquid-dock__label">{tab.label}</span>
    </button>
  {/each}
</nav>
