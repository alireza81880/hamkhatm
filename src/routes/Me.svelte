<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Claim, type Khatm } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatRelativeTime } from '../lib/format';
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
    } catch {
      store.toast('خطا در بارگذاری داشبورد', 'err');
    } finally {
      loading = false;
    }
  });
</script>

<div class="space-y-4">
  <header class="pt-2">
    <h1 class="page-title">داشبورد من</h1>
  </header>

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
        <p class="font-bold text-sm">سهم فعالی ندارید</p>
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
              <div class="flex items-center gap-2 mt-1">
                <span class="pill pill-fox">{c.part_label ?? `${formatFaNumber(c.pledged)} ${c.khatm_unit ?? ''}`}</span>
                <span class="text-[11px]" style="color: var(--mut);">{formatRelativeTime(c.created_at)}</span>
              </div>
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
      <div class="card-surface p-6 text-center text-sm" style="color: var(--mut);">
        تاریخچهٔ شما فعلاً خالی است.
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
              </div>
            </div>
            <Icon name="arrow-left" size={18} />
          </button>
        {/each}
      </div>
    {/if}
  {/if}
</div>
