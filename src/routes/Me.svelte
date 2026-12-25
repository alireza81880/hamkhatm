<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Claim, type Khatm } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatRelativeTime } from '../lib/format';
  import { errorText } from '../lib/errors';
  import MiniRing from '../components/MiniRing.svelte';
  import Icon from '../components/Icon.svelte';

  let tab = $state<'active' | 'owned' | 'history'>('active');
  let loading = $state(true);
  let claims = $state<Claim[]>([]);
  let khatms = $state<Khatm[]>([]);

  const activeClaims = $derived(claims.filter((c) => c.state === 'active' && c.khatm_status === 'open'));
  const historyClaims = $derived(claims.filter((c) => c.state !== 'active' || c.khatm_status !== 'open'));

  onMount(async () => {
    try {
      const [c, k] = await Promise.all([api.getMyClaims(), api.getMyKhatms()]);
      claims = c;
      khatms = k;
    } catch (err) {
      store.toast(errorText(err, 'داشبورد بارگذاری نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      loading = false;
    }
  });
</script>

<div class="space-y-4">
  <header class="pt-2 flex items-center justify-between gap-2">
    <h1 class="page-title">داشبورد من</h1>
    <span class="pill pill-mut text-[10px]">{store.user?.first_name ?? 'همراه'}</span>
  </header>

  <div class="grid grid-cols-4 gap-2" aria-label="ابزارهای معنوی">
    <button type="button" class="card-surface card-interactive quick-tool" onclick={() => store.navigate({ name: 'recap' })}>
      <span class="quick-tool-icon"><Icon name="scroll" size={18} /></span>
      <span class="text-[10.5px] font-bold">کارنامهٔ معنوی</span>
    </button>
    <button type="button" class="card-surface card-interactive quick-tool" onclick={() => store.navigate({ name: 'memorials' })}>
      <span class="quick-tool-icon"><Icon name="candle" size={18} /></span>
      <span class="text-[10.5px] font-bold">یادبودها</span>
    </button>
    <button type="button" class="card-surface card-interactive quick-tool" onclick={() => store.navigate({ name: 'recurring' })}>
      <span class="quick-tool-icon"><Icon name="calendar" size={18} /></span>
      <span class="text-[10.5px] font-bold">تکرارشونده</span>
    </button>
    <button type="button" class="card-surface card-interactive quick-tool" onclick={() => store.navigate({ name: 'tasbih' })}>
      <span class="quick-tool-icon"><Icon name="beads" size={18} /></span>
      <span class="text-[10.5px] font-bold">تسبیح</span>
    </button>
  </div>

  <div class="grid grid-cols-3 gap-1.5 p-1 rounded-2xl" style="background: var(--bg2); border: 1px solid var(--line);">
    <button
      type="button"
      aria-pressed={tab === 'active'}
      class="segment-button min-h-11 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition-colors"
      style="background: {tab === 'active' ? 'var(--card)' : 'transparent'}; color: {tab === 'active' ? 'var(--fox)' : 'var(--mut)'};"
      onclick={() => (tab = 'active')}
    >
      سهم‌های فعال
    </button>
    <button
      type="button"
      aria-pressed={tab === 'owned'}
      class="segment-button min-h-11 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition-colors"
      style="background: {tab === 'owned' ? 'var(--card)' : 'transparent'}; color: {tab === 'owned' ? 'var(--fox)' : 'var(--mut)'};"
      onclick={() => (tab = 'owned')}
    >
      ساخته‌های من
    </button>
    <button
      type="button"
      aria-pressed={tab === 'history'}
      class="segment-button min-h-11 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition-colors"
      style="background: {tab === 'history' ? 'var(--card)' : 'transparent'}; color: {tab === 'history' ? 'var(--fox)' : 'var(--mut)'};"
      onclick={() => (tab = 'history')}
    >
      تاریخچه
    </button>
  </div>

  {#if loading}
    <div class="space-y-3">
      <div class="skeleton h-20 w-full"></div>
      <div class="skeleton h-20 w-full"></div>
    </div>
  {:else if tab === 'active'}
    {#if activeClaims.length === 0}
      <div class="card-surface p-6 text-center space-y-2">
        <p class="font-bold text-sm">هنوز سهم فعالی ندارید</p>
        <p class="text-xs" style="color: var(--mut);">از لینک گروه یک ختم را باز کنید یا ختم جدیدی بسازید.</p>
        <button type="button" class="ember-btn mt-2" onclick={() => store.goTab('templates')}>ساخت ختم جدید</button>
      </div>
    {:else}
      <div class="list-group">
        {#each activeClaims as c (c.id)}
          <button
            type="button"
            class="list-row w-full p-4 justify-between text-right"
            onclick={() => store.navigate({ name: 'khatm', id: c.khatm_id })}
          >
            <div class="min-w-0">
              <div class="font-bold text-sm truncate">{c.khatm_title}</div>
              <div class="flex flex-wrap items-center gap-2 mt-1">
                <span class="pill pill-fox">{c.part_label ?? `${formatFaNumber(c.pledged)} ${c.khatm_unit ?? ''}`}</span>
                {#if c.niyabat_for}
                  <span class="pill pill-mut"><Icon name="gift" size={11} /> نیابت از {c.niyabat_for}</span>
                {/if}
                <span class="text-[11px]" style="color: var(--mut);">{formatRelativeTime(c.created_at)}</span>
              </div>
              {#if c.niyat}
                <div class="text-[11px] mt-1 truncate" style="color: var(--mut);">«{c.niyat}»</div>
              {/if}
            </div>
            <Icon name="arrow-left" size={18} />
          </button>
        {/each}
      </div>
    {/if}
  {:else if tab === 'owned'}
    {#if khatms.length === 0}
      <div class="card-surface p-6 text-center space-y-2">
        <p class="font-bold text-sm">هنوز ختمی نساخته‌اید</p>
        <button type="button" class="ember-btn mt-2" onclick={() => store.goTab('templates')}>انتخاب قالب</button>
      </div>
    {:else}
      <div class="list-group">
        {#each khatms as k (k.id)}
          <button
            type="button"
            class="list-row w-full p-3.5 text-right"
            onclick={() => store.navigate({ name: 'khatm', id: k.id })}
          >
            <MiniRing progress={k.progress} status={k.status} />
            <div class="min-w-0 flex-1">
              <div class="font-bold text-sm truncate">{k.title}</div>
              <div class="flex items-center gap-2 mt-1">
                <span class="pill {k.status === 'completed' ? 'pill-ok' : k.status === 'open' ? 'pill-fox' : 'pill-mut'}">
                  {k.status === 'completed' ? 'تکمیل‌شده' : k.status === 'open' ? 'فعال' : 'بسته'}
                </span>
                <span class="text-[11px]" style="color: var(--mut);">{formatFaNumber(k.participants ?? 0)} مشارکت‌کننده</span>
              </div>
            </div>
            <Icon name="arrow-left" size={18} />
          </button>
        {/each}
      </div>
    {/if}
  {:else}
    {#if historyClaims.length === 0}
      <div class="card-surface p-6 text-center space-y-2">
        <p class="font-bold text-sm m-0">هنوز سابقه‌ای ثبت نشده</p>
        <p class="text-xs m-0" style="color: var(--mut);">
          سهم‌های انجام‌شده و رهاشدهٔ شما اینجا دیده می‌شوند.
        </p>
      </div>
    {:else}
      <div class="list-group">
        {#each historyClaims as c (c.id)}
          <button
            type="button"
            class="list-row w-full p-3.5 justify-between text-right"
            onclick={() => store.navigate({ name: 'khatm', id: c.khatm_id })}
          >
            <div class="min-w-0">
              <div class="font-bold text-sm truncate">{c.khatm_title}</div>
              <div class="flex items-center gap-2 mt-1">
                <span class="pill {c.state === 'done' ? 'pill-ok' : 'pill-mut'}">
                  {c.state === 'done' ? 'انجام‌شده ✓' : 'رهاشده'}
                </span>
                <span class="text-xs" style="color: var(--mut);">
                  {c.part_label ?? `${formatFaNumber(c.done || c.pledged)} ${c.khatm_unit ?? ''}`}
                </span>
                {#if c.niyabat_for}
                  <span class="pill pill-mut"><Icon name="gift" size={11} /> از {c.niyabat_for}</span>
                {/if}
              </div>
              {#if c.niyat}
                <div class="text-[11px] mt-1 truncate" style="color: var(--mut);">«{c.niyat}»</div>
              {/if}
            </div>
            <Icon name="arrow-left" size={18} />
          </button>
        {/each}
      </div>
    {/if}
  {/if}
</div>
