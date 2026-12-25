<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Recap } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber } from '../lib/format';
  import { errorText } from '../lib/errors';
  import { formatJalali } from '../../shared/temporal';
  import type { ShareCardOptions } from '../lib/share-card';
  import ShareCardModal from '../components/ShareCardModal.svelte';
  import Icon from '../components/Icon.svelte';

  let days = $state(30);
  let loading = $state(true);
  let recap = $state<Recap | null>(null);
  let cardOptions = $state<ShareCardOptions | null>(null);

  async function load(d: number) {
    loading = true;
    try {
      recap = await api.getRecap(d);
    } catch (err) {
      store.toast(errorText(err, 'کارنامهٔ معنوی دریافت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    load(days);
  });

  function setDays(d: number) {
    if (days === d) return;
    days = d;
    load(d);
  }

  function buildCard() {
    if (!recap) return;
    const r = recap;
    const unitText =
      r.by_unit.length > 0
        ? r.by_unit.slice(0, 2).map((u) => `${formatFaNumber(u.total)} ${u.unit}`).join(' • ')
        : `${formatFaNumber(r.count_total)} ذکر`;
    cardOptions = {
      kind: 'recap',
      badge: 'مرور معنوی',
      title: `کارنامهٔ ${r.first_name}`,
      subtitle: `${periodLabel(days)} • از ${formatJalali(r.from)} تا ${formatJalali(r.to)}`,
      lines: [
        { label: 'ختم‌های تکمیل‌شده', value: formatFaNumber(r.khatms_completed) },
        { label: 'سهم‌های انجام‌شده', value: formatFaNumber(r.parts_done) },
        { label: 'مجموع ذکر و تلاوت', value: unitText },
        { label: 'آمین‌های داده‌شده', value: formatFaNumber(r.amins_given) }
      ],
      footer: 'هم‌نوا — ختم و ذکر گروهی'
    };
  }

  function periodLabel(d: number) {
    return d === 30 ? '۳۰ روز اخیر' : d === 365 ? 'یک سال اخیر' : 'از ابتدا';
  }

  const siteUrl = $derived(typeof window !== 'undefined' ? `${window.location.origin}/` : '');

  const shareText = $derived.by(() => {
    if (!recap) return '';
    const r = recap;
    return (
      `📜 کارنامهٔ معنوی من در هم‌نوا (${periodLabel(r.days)})\n` +
      `🌿 ${formatFaNumber(r.khatms_completed)} ختم تکمیل‌شده\n` +
      `✅ ${formatFaNumber(r.parts_done)} سهم انجام‌شده\n` +
      `✨ ${formatFaNumber(r.count_total)} ذکر و تلاوت\n` +
      `🤲 ${formatFaNumber(r.amins_given)} آمین داده‌شده`
    );
  });
</script>

<div class="space-y-4 anim-enter">
  <header class="pt-3 flex items-center gap-2.5">
    <button
      type="button"
      class="ghost-btn !min-h-10 !w-10 !p-0 shrink-0"
      aria-label="بازگشت"
      onclick={() => store.back()}
    >
      <Icon name="arrow-right" size={18} />
    </button>
    <div>
      <h1 class="page-title">کارنامهٔ معنوی</h1>
      <p class="text-xs mt-0.5" style="color: var(--mut);">مرور کارهای خوبتان و ساخت کارت قابل اشتراک.</p>
    </div>
  </header>

  <div class="grid grid-cols-3 gap-1.5 p-1 rounded-2xl" style="background: var(--bg2); border: 1px solid var(--line);">
    <button
      type="button"
      class="segment-button min-h-11 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer"
      aria-pressed={days === 30}
      onclick={() => setDays(30)}
    >
      ۳۰ روز اخیر
    </button>
    <button
      type="button"
      class="segment-button min-h-11 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer"
      aria-pressed={days === 365}
      onclick={() => setDays(365)}
    >
      یک سال اخیر
    </button>
    <button
      type="button"
      class="segment-button min-h-11 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer"
      aria-pressed={days === 3650}
      onclick={() => setDays(3650)}
    >
      از ابتدا
    </button>
  </div>

  {#if loading}
    <div class="space-y-3">
      <div class="skeleton h-28 w-full"></div>
      <div class="skeleton h-48 w-full"></div>
    </div>
  {:else if recap}
    <section class="card-surface p-4 space-y-3">
      <div class="text-xs" style="color: var(--mut);">
        {formatJalali(recap.from)} تا {formatJalali(recap.to)}
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div class="recap-cell">
          <span class="recap-value" style="color: var(--ok);">{formatFaNumber(recap.khatms_completed)}</span>
          <span class="recap-label">ختم تکمیل‌شده</span>
        </div>
        <div class="recap-cell">
          <span class="recap-value" style="color: var(--brand);">{formatFaNumber(recap.khatms_created)}</span>
          <span class="recap-label">ختم ساخته‌شده</span>
        </div>
        <div class="recap-cell">
          <span class="recap-value">{formatFaNumber(recap.parts_done)}</span>
          <span class="recap-label">سهم انجام‌شده</span>
        </div>
        <div class="recap-cell">
          <span class="recap-value">{formatFaNumber(recap.count_total)}</span>
          <span class="recap-label">مجموع ذکر و صلوات</span>
        </div>
        <div class="recap-cell">
          <span class="recap-value" style="color: var(--ok);">{formatFaNumber(recap.amins_given)}</span>
          <span class="recap-label">آمین داده‌شده</span>
        </div>
        <div class="recap-cell">
          <span class="recap-value" style="color: var(--brand);">{formatFaNumber(recap.amins_received)}</span>
          <span class="recap-label">آمین دریافت‌شده</span>
        </div>
        <div class="recap-cell">
          <span class="recap-value">{formatFaNumber(recap.zikr_count)}</span>
          <span class="recap-label">ذکر در اتاق‌های هم‌ذکری</span>
        </div>
        <div class="recap-cell">
          <span class="recap-value">{formatFaNumber(recap.chain_passes)}</span>
          <span class="recap-label">پاس زنجیرهٔ امانت</span>
        </div>
      </div>

      {#if recap.by_unit.length > 0}
        <div class="pt-3 border-t space-y-1.5" style="border-color: var(--line);">
          <div class="text-xs font-bold">جزئیات بر اساس واحد</div>
          {#each recap.by_unit as u (u.unit)}
            <div class="flex items-center justify-between text-xs" style="color: var(--mut);">
              <span>{u.unit}</span>
              <strong class="tabular-nums" style="color: var(--txt);">{formatFaNumber(u.total)}</strong>
            </div>
          {/each}
        </div>
      {/if}

      {#if recap.gifts_given > 0}
        <div class="pill pill-fox">🎁 {formatFaNumber(recap.gifts_given)} هدیهٔ نیابت</div>
      {/if}
    </section>

    <button type="button" class="ember-btn w-full fox-glow" onclick={buildCard}>
      <Icon name="scroll" size={18} />
      ساخت کارت مرور معنوی
    </button>

    {#if recap.claims_done === 0 && recap.khatms_created === 0 && recap.amins_given === 0 && recap.zikr_count === 0}
      <section class="card-surface p-4 text-center space-y-2">
        <p class="text-xs m-0" style="color: var(--mut);">
          هنوز در این بازه اقدامی ثبت نشده. با یک ختم یا تسبیح شروع کنید.
        </p>
        <button type="button" class="ghost-btn text-xs" onclick={() => store.navigate({ name: 'tasbih' })}>
          <Icon name="beads" size={15} />
          باز کردن تسبیح
        </button>
      </section>
    {/if}
  {/if}
</div>

<ShareCardModal
  options={cardOptions}
  shareTitle="کارت مرور معنوی"
  shareText={shareText}
  shareUrl={recap ? siteUrl : ''}
  fileName="hamkhatm-recap.png"
  onclose={() => (cardOptions = null)}
/>
