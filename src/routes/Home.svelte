<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Khatm, type PublicStats, type Claim } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatDeadline } from '../lib/format';
  import Icon from '../components/Icon.svelte';
  import MiniRing from '../components/MiniRing.svelte';

  let loading = $state(true);
  let stats = $state<PublicStats | null>(null);
  let myKhatms = $state<Khatm[]>([]);
  let myClaims = $state<Claim[]>([]);

  const activeClaims = $derived(myClaims.filter((c) => c.state === 'active' && c.khatm_status === 'open'));

  onMount(async () => {
    try {
      const [s, k, c] = await Promise.all([
        api.getStatsPublic().catch(() => null),
        api.getMyKhatms().catch(() => []),
        api.getMyClaims().catch(() => [])
      ]);
      stats = s;
      myKhatms = k;
      myClaims = c;
    } finally {
      loading = false;
    }
  });
</script>

<div class="space-y-5 anim-enter">
  <!-- Header -->
  <header class="flex items-center justify-between pt-3">
    <div>
      <h1 class="text-2xl font-extrabold tracking-tight flex items-center gap-2">
        <span
          class="inline-flex w-8 h-8 rounded-xl items-center justify-center fox-glow"
          style="background: var(--ember); color: var(--fox-ink);"
        >
          <Icon name="sparkles" size={17} />
        </span>
        هم‌ختم
      </h1>
      <p class="text-xs mt-0.5" style="color: var(--mut);">ختمِ گروهی، شفاف و بدون شلوغی</p>
    </div>
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="ghost-btn !min-h-10 !w-10 !p-0"
        aria-label={store.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
        onclick={() => store.toggleTheme()}
      >
        <Icon name={store.theme === 'dark' ? 'sun' : 'moon'} size={18} />
      </button>
      <button
        type="button"
        class="ghost-btn !min-h-10 !w-10 !p-0"
        aria-label="تنظیمات"
        onclick={() => store.navigate({ name: 'settings' })}
      >
        <Icon name="settings" size={18} />
      </button>
    </div>
  </header>

  <!-- Foxhole-inspired Editorial Hero -->
  <section class="card-surface p-6 relative overflow-hidden">
    <div
      class="absolute -top-16 -left-16 w-40 h-40 rounded-full opacity-12 pointer-events-none"
      style="background: var(--fox); filter: blur(36px);"
    ></div>
    <span class="pill pill-fox mb-3">سلام {store.user?.first_name ?? 'دوست گرامی'}</span>
    <h2 class="text-xl font-extrabold leading-snug m-0">
      ختم‌های جمعی را منظم بسازید و لحظه‌ای تکمیل کنید.
    </h2>
    <p class="text-sm mt-2 leading-relaxed m-0" style="color: var(--mut);">
      برای قرآن (بر حسب جزء)، صلوات یا هر ذکر جمعی لینک بسازید، در اکسپلور منتشر کنید و بگذارید همه با یک تپ سهم خود را تایید کنند.
    </p>
    <div class="mt-5 flex gap-2.5">
      <button type="button" class="ember-btn flex-1 fox-glow" onclick={() => store.goTab('templates')}>
        <Icon name="plus" size={18} />
        <span>ساخت ختم</span>
      </button>
      <button type="button" class="ghost-btn flex-1" onclick={() => store.goTab('explore')}>
        <Icon name="compass" size={17} />
        <span>اکسپلور</span>
      </button>
    </div>
  </section>

  <!-- Public aggregate stats -->
  {#if stats}
    <section class="grid grid-cols-3 gap-2.5">
      <div class="card-surface p-3.5 text-center">
        <div class="text-2xl font-extrabold tabular-nums" style="color: var(--ok);">{formatFaNumber(stats.completed)}</div>
        <div class="text-[11px] font-medium mt-0.5" style="color: var(--mut);">تکمیل‌شده</div>
      </div>
      <div class="card-surface p-3.5 text-center">
        <div class="text-2xl font-extrabold tabular-nums" style="color: var(--fox);">{formatFaNumber(stats.active)}</div>
        <div class="text-[11px] font-medium mt-0.5" style="color: var(--mut);">در جریان</div>
      </div>
      <div class="card-surface p-3.5 text-center">
        <div class="text-2xl font-extrabold tabular-nums" style="color: var(--txt);">{formatFaNumber(stats.contributions)}</div>
        <div class="text-[11px] font-medium mt-0.5" style="color: var(--mut);">سهم تاییدشده</div>
      </div>
    </section>
  {/if}

  {#if loading}
    <div class="space-y-3">
      <div class="skeleton h-20 w-full"></div>
      <div class="skeleton h-20 w-full"></div>
    </div>
  {:else}
    {#if activeClaims.length > 0}
      <section class="space-y-2.5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-extrabold">سهم‌های در انتظار تایید شما</h3>
          <button
            type="button"
            class="text-xs font-semibold bg-transparent border-0 cursor-pointer"
            style="color: var(--fox);"
            onclick={() => store.goTab('me')}
          >
            همه
          </button>
        </div>
        {#each activeClaims.slice(0, 3) as claim, i (claim.id)}
          <button
            type="button"
            class="card-surface card-interactive anim-stagger w-full p-3.5 flex items-center justify-between gap-3 text-right cursor-pointer"
            style="--i: {i};"
            onclick={() => store.navigate({ name: 'khatm', id: claim.khatm_id })}
          >
            <div class="min-w-0">
              <div class="font-bold text-sm truncate">{claim.khatm_title ?? 'ختم'}</div>
              <div class="text-xs mt-1 flex items-center gap-2" style="color: var(--mut);">
                <span class="pill pill-fox">
                  {claim.part_label ?? `${formatFaNumber(claim.pledged)} ${claim.khatm_unit ?? ''}`}
                </span>
                {#if claim.khatm_deadline}
                  <span>{formatDeadline(claim.khatm_deadline)}</span>
                {/if}
              </div>
            </div>
            <Icon name="arrow-left" size={18} />
          </button>
        {/each}
      </section>
    {/if}

    <section class="space-y-2.5">
      <h3 class="text-sm font-extrabold">ختم‌های اخیر</h3>

      {#if myKhatms.length === 0}
        <div class="card-surface p-6 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center" style="background: var(--bg2); color: var(--fox);">
            <Icon name="book" size={24} />
          </div>
          <div>
            <p class="font-bold text-sm">هنوز ختمی نساخته‌اید</p>
            <p class="text-xs mt-1" style="color: var(--mut);">از یک قالب آماده شروع کنید یا به اکسپلور سر بزنید.</p>
          </div>
          <button type="button" class="ember-btn" onclick={() => store.goTab('templates')}>
            <Icon name="plus" size={18} />
            انتخاب قالب
          </button>
        </div>
      {:else}
        {#each myKhatms.slice(0, 5) as k, i (k.id)}
          <button
            type="button"
            class="card-surface card-interactive anim-stagger w-full p-3.5 flex items-center gap-3 text-right cursor-pointer"
            style="--i: {i};"
            onclick={() => store.navigate({ name: 'khatm', id: k.id })}
          >
            <MiniRing progress={k.progress} status={k.status} />
            <div class="min-w-0 flex-1">
              <div class="font-bold text-sm truncate">{k.title}</div>
              <div class="flex flex-wrap items-center gap-1.5 mt-1">
                <span class="pill {k.status === 'completed' ? 'pill-ok' : k.status === 'open' ? 'pill-fox' : 'pill-mut'}">
                  {k.status === 'completed' ? 'تکمیل‌شده' : k.status === 'open' ? 'فعال' : 'بسته'}
                </span>
                {#if k.is_public}
                  <span class="pill pill-mut">
                    <Icon name="globe" size={11} />
                    اکسپلور
                  </span>
                {/if}
              </div>
            </div>
            <Icon name="arrow-left" size={18} />
          </button>
        {/each}
      {/if}
    </section>
  {/if}
</div>
