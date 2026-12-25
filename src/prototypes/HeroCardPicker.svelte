<script lang="ts">
  import { onMount } from 'svelte';
  import { formatFaNumber } from '../lib/format';
  import { store } from '../lib/store.svelte';
  import MiniRing from '../components/MiniRing.svelte';
  import Icon from '../components/Icon.svelte';

  const variants = [
    { id: 'glass', name: 'Glass', axis: 'Frosted translucent glass, hairline borders' },
    { id: 'neon', name: 'Neon', axis: 'Bold fox-orange + cyan tactical glow' },
    { id: 'editorial', name: 'Editorial', axis: 'Large expressive type, glassy CTA pill' }
  ];

  let current = $state(0);
  let mountKey = $state(0);
  let ready = $state(false);
  let pickerEl: HTMLElement | undefined = $state();
  let highlightEl: HTMLSpanElement | undefined = $state();
  let itemEls: (HTMLButtonElement | null)[] = $state([null, null, null]);

  function moveHighlight() {
    const el = itemEls[current];
    if (!el || !highlightEl) return;
    highlightEl.style.width = `${el.offsetWidth}px`;
    highlightEl.style.transform = `translateX(${el.offsetLeft}px)`;
  }

  function setActive(i: number) {
    if (i < 0 || i >= variants.length) return;
    current = i;
    mountKey++;
    moveHighlight();
    const url = new URL(location.href);
    url.searchParams.set('v', String(i + 1));
    history.replaceState(null, '', url);
  }

  function replay() {
    mountKey++;
  }

  onMount(() => {
    store.initTheme();
    const requested = parseInt(new URLSearchParams(location.search).get('v') ?? '', 10);
    current = requested >= 1 && requested <= variants.length ? requested - 1 : 0;

    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= variants.length) setActive(num - 1);
      else if (e.key === 'ArrowRight') setActive((current + 1) % variants.length);
      else if (e.key === 'ArrowLeft') setActive((current - 1 + variants.length) % variants.length);
      else if (e.key === 'r' || e.key === 'R') replay();
    };

    const onResize = () => moveHighlight();
    window.addEventListener('resize', onResize);
    document.addEventListener('keydown', onKey);

    requestAnimationFrame(() => {
      moveHighlight();
      requestAnimationFrame(() => {
        ready = true;
      });
    });

    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('keydown', onKey);
    };
  });

  const sample = {
    title: 'ختم قرآن شب جمعه',
    niyat: 'شادی روح اموات و عاقبت‌به‌خیری جمع',
    done: 9,
    total: 30,
    participants: 11,
    daysLeft: 3
  };
  const pct = sample.done / sample.total;
</script>

<!-- Quick Light/Dark toggle in prototype corner -->
<button
  type="button"
  class="ghost-btn !min-h-10 !w-10 !p-0 fixed top-5 left-5 z-50"
  aria-label={store.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
  onclick={() => store.toggleTheme()}
>
  <Icon name={store.theme === 'dark' ? 'sun' : 'moon'} size={18} />
</button>

<div class="min-h-dvh px-4 pt-12 pb-28 max-w-xl mx-auto flex flex-col justify-center">
  {#key mountKey}
    {#if current === 0}
      <!-- Variant 1: Glass (ultra clean frosted glass) -->
      <section class="anim-enter card-surface card-interactive p-5 space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <span class="pill pill-fox mb-1.5">در حال برگزاری</span>
            <h2 class="text-lg font-extrabold m-0">{sample.title}</h2>
            <p class="text-xs mt-1 m-0" style="color: var(--mut);">{sample.niyat}</p>
          </div>
          <MiniRing progress={pct} size={62} />
        </div>

        <div class="space-y-1.5">
          <div class="flex justify-between text-xs tabular-nums" style="color: var(--mut);">
            <span>{formatFaNumber(sample.done)} از {formatFaNumber(sample.total)} جزء</span>
            <span style="color: var(--txt); font-weight: 700;">{formatFaNumber(sample.daysLeft)} روز مانده</span>
          </div>
          <div class="h-2 rounded-full overflow-hidden" style="background: var(--line);">
            <div
              class="h-full rounded-full"
              style="width: {pct * 100}%; background: var(--ember); transition: width 260ms var(--ease-out);"
            ></div>
          </div>
        </div>

        <div class="flex gap-2.5 pt-1">
          <a href="/" class="ember-btn flex-1 no-underline">
            <Icon name="plus" size={16} />
            ورود به ختم
          </a>
          <a href="/" class="ghost-btn no-underline">دعوت</a>
        </div>
      </section>
    {:else if current === 1}
      <!-- Variant 2: Neon Tactical (Foxhole obsidian + glowing neon ring/buttons) -->
      <section
        class="anim-pop relative overflow-hidden rounded-3xl p-6 space-y-5"
        style="
          background: {store.theme === 'dark'
            ? 'linear-gradient(155deg, rgba(19, 27, 46, 0.82), rgba(10, 14, 24, 0.90))'
            : 'linear-gradient(155deg, rgba(255, 255, 255, 0.86), rgba(255, 244, 235, 0.82))'};
          -webkit-backdrop-filter: blur(24px) saturate(180%);
          backdrop-filter: blur(24px) saturate(180%);
          border: 1px solid color-mix(in srgb, var(--fox) 42%, var(--line));
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, {store.theme === 'dark' ? '0.18' : '0.85'}),
            0 0 42px -12px color-mix(in srgb, var(--fox) 50%, transparent),
            0 0 60px -24px color-mix(in srgb, var(--blob2) 45%, transparent);
        "
      >
        <div class="flex items-center gap-4">
          <div class="rounded-full p-1" style="box-shadow: 0 0 26px -4px color-mix(in srgb, var(--fox) 60%, transparent);">
            <MiniRing progress={pct} size={72} />
          </div>
          <div class="min-w-0 flex-1">
            <span class="pill pill-ok mb-1.5">● زنده • {formatFaNumber(sample.participants)} همراه</span>
            <h2 class="text-xl font-extrabold m-0 truncate">{sample.title}</h2>
            <p class="text-xs mt-0.5 m-0 truncate" style="color: var(--mut);">{sample.niyat}</p>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2.5 text-center">
          <div class="rounded-2xl p-3" style="background: var(--ok-soft); border: 1px solid color-mix(in srgb, var(--ok) 28%, transparent);">
            <div class="text-lg font-extrabold tabular-nums" style="color: var(--ok);">{formatFaNumber(sample.done)}</div>
            <div class="text-[11px]" style="color: var(--mut);">تأییدشده</div>
          </div>
          <div class="rounded-2xl p-3" style="background: var(--fox-soft); border: 1px solid color-mix(in srgb, var(--fox) 28%, transparent);">
            <div class="text-lg font-extrabold tabular-nums" style="color: var(--fox);">{formatFaNumber(sample.total - sample.done)}</div>
            <div class="text-[11px]" style="color: var(--mut);">باقی‌مانده</div>
          </div>
          <div class="rounded-2xl p-3" style="background: var(--card); border: 1px solid var(--line);">
            <div class="text-lg font-extrabold tabular-nums">{formatFaNumber(sample.participants)}</div>
            <div class="text-[11px]" style="color: var(--mut);">همراه</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <a href="/" class="ember-btn no-underline">
            <Icon name="plus" size={16} />
            ورود به ختم
          </a>
          <a href="/" class="ok-btn no-underline">
            <Icon name="check" size={16} />
            تأیید سریع
          </a>
        </div>
      </section>
    {:else}
      <!-- Variant 3: Editorial Glass -->
      <section class="anim-enter card-surface card-interactive py-9 px-6 space-y-5 text-center">
        <div class="text-xs font-bold tracking-wide" style="color: var(--fox);">نیت: {sample.niyat}</div>
        <h2 class="text-3xl font-extrabold leading-snug m-0">{sample.title}</h2>
        <div class="text-5xl font-extrabold tabular-nums" style="color: var(--txt);">
          {formatFaNumber(sample.done)}<span class="text-xl font-medium" style="color: var(--mut);"> / {formatFaNumber(sample.total)} جزء</span>
        </div>
        <p class="text-sm leading-relaxed max-w-sm mx-auto m-0" style="color: var(--mut);">
          {formatFaNumber(sample.participants)} نفر همراه شده‌اند و {formatFaNumber(sample.daysLeft)} روز تا پایان مهلت باقی است.
        </p>
        <div class="pt-2 flex justify-center gap-2.5">
          <a href="/" class="ember-btn no-underline px-7">برگشت به برنامه اصلی</a>
        </div>
      </section>
    {/if}
  {/key}
</div>

<!-- Verbatim picker chrome from PICKER.md -->
<nav
  bind:this={pickerEl}
  class="proto-picker"
  data-ready={ready ? '' : undefined}
  aria-label="Prototype variants"
  dir="ltr"
>
  <span bind:this={highlightEl} class="proto-picker-highlight" aria-hidden="true"></span>
  {#each variants as v, i (v.id)}
    <button
      bind:this={itemEls[i]}
      type="button"
      class="proto-picker-item"
      data-active={current === i ? '' : undefined}
      aria-current={current === i ? 'true' : undefined}
      onclick={() => setActive(i)}
    >
      {v.name}
    </button>
  {/each}
  <span class="proto-picker-divider" aria-hidden="true"></span>
  <button
    type="button"
    class="proto-picker-item proto-picker-replay"
    aria-label="Replay animation (R)"
    onclick={replay}
  >
    ↻
  </button>
</nav>

<style>
  .proto-picker {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    border-radius: 999px;
    background: rgba(10, 10, 10, 0.82);
    -webkit-backdrop-filter: blur(12px) saturate(1.4);
    backdrop-filter: blur(12px) saturate(1.4);
    box-shadow:
      0 0 0 1px rgba(255, 255, 255, 0.08) inset,
      0 8px 24px rgba(0, 0, 0, 0.24),
      0 2px 6px rgba(0, 0, 0, 0.12);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 13px;
    line-height: 1;
    -webkit-font-smoothing: antialiased;
    user-select: none;
    -webkit-user-select: none;
  }

  .proto-picker-highlight {
    position: absolute;
    top: 4px;
    left: 0;
    height: 28px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
  }

  .proto-picker[data-ready] .proto-picker-highlight {
    transition:
      transform 250ms cubic-bezier(0.23, 1, 0.32, 1),
      width 250ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  @media (prefers-reduced-motion: reduce) {
    .proto-picker[data-ready] .proto-picker-highlight { transition: none; }
  }

  .proto-picker-item {
    position: relative;
    display: flex;
    align-items: center;
    height: 28px;
    padding: 0 12px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: rgba(255, 255, 255, 0.55);
    font: inherit;
    cursor: pointer;
    transition:
      color 150ms ease-out,
      transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  @media (hover: hover) and (pointer: fine) {
    .proto-picker-item:hover {
      color: rgba(255, 255, 255, 0.85);
    }
  }

  .proto-picker-item:active {
    transform: scale(0.97);
  }

  .proto-picker-item:focus-visible {
    outline: 2px solid rgba(255, 255, 255, 0.4);
    outline-offset: 2px;
  }

  .proto-picker-item[data-active] {
    color: #fff;
  }

  .proto-picker-divider {
    width: 1px;
    height: 16px;
    margin: 0 4px;
    background: rgba(255, 255, 255, 0.12);
  }

  .proto-picker-replay {
    padding: 0 10px;
    font-size: 14px;
  }
</style>
