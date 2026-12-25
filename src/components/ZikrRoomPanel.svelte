<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { api, type ZikrRoom } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber } from '../lib/format';
  import { errorText } from '../lib/errors';
  import { toFaDigits, countdownLabel } from '../../shared/temporal';
  import { hapticImpact, hapticNotify, confirmNative } from '../lib/eitaa';
  import Icon from './Icon.svelte';

  interface Props {
    room: ZikrRoom;
    onchange?: (room: ZikrRoom) => void;
    onclose?: () => void;
  }

  let { room, onchange, onclose }: Props = $props();

  let snapshot = $state<ZikrRoom>(untrack(() => room));
  let busy = $state(false);
  let pulse = $state(0);
  let nowState = $state(Math.floor(Date.now() / 1000));

  $effect(() => {
    snapshot = room;
  });

  const isLive = $derived(snapshot.phase === 'live');
  const isOwner = $derived(Boolean(store.user && snapshot.created_by === store.user.id));
  const progress = $derived(Math.max(0, Math.min(1, snapshot.target_count > 0 ? snapshot.total_count / snapshot.target_count : 0)));
  const R = 76;
  const CIRC = 2 * Math.PI * R;
  const dashOffset = $derived(CIRC * (1 - progress));
  const remainingMin = $derived(Math.max(0, Math.ceil((snapshot.ends_at - nowState) / 60)));

  async function refresh() {
    try {
      const fresh = await api.getZikrRoom(snapshot.id);
      snapshot = fresh;
      nowState = Math.floor(Date.now() / 1000);
      onchange?.(fresh);
    } catch { /* ignore transient polling errors */ }
  }

  onMount(() => {
    nowState = Math.floor(Date.now() / 1000);
    const timer = window.setInterval(refresh, 5000);
    return () => window.clearInterval(timer);
  });

  async function sayZikr(amount: number) {
    if (busy) return;
    if (!isLive) {
      store.toast(snapshot.phase === 'upcoming' ? 'این اتاق ذکر هنوز شروع نشده است' : 'این اتاق ذکر به پایان رسیده است', 'info');
      return;
    }
    busy = true;
    hapticImpact('light');
    try {
      const before = snapshot.total_count;
      const fresh = await api.zikrTick(snapshot.id, amount);
      snapshot = fresh;
      nowState = Math.floor(Date.now() / 1000);
      pulse += 1;
      onchange?.(fresh);
      if (before < snapshot.target_count && fresh.total_count >= snapshot.target_count) {
        hapticNotify('success');
        store.toast('ذکر جمعی به هدف رسید؛ قبول باشد 🌿', 'ok');
      }
    } catch (err) {
      hapticNotify('error');
      store.toast(errorText(err, 'ذکر ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
      await refresh();
    } finally {
      busy = false;
    }
  }

  async function endRoom() {
    if (busy || !isOwner) return;
    const ok = await confirmNative(`اتاق ذکر «${snapshot.title}» بسته شود؟ شمارش بعد از بستن متوقف می‌شود.`);
    if (!ok) return;
    busy = true;
    try {
      const fresh = await api.endZikrRoom(snapshot.id);
      snapshot = fresh;
      onchange?.(fresh);
      hapticNotify('success');
      store.toast('اتاق ذکر بسته شد', 'info');
    } catch (err) {
      store.toast(errorText(err, 'اتاق ذکر بسته نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      busy = false;
    }
  }
</script>

<section class="card-surface p-4 space-y-4 zikr-panel">
  <div class="flex items-start justify-between gap-2">
    <div class="min-w-0">
      <h3 class="text-sm font-extrabold m-0 truncate">{snapshot.title}</h3>
      <p class="text-[11px] mt-1 m-0" style="color: var(--mut);">
        {#if snapshot.phase === 'live'}
          <span class="live-dot" aria-hidden="true"></span>
          در حال برگزاری • {toFaDigits(remainingMin)} دقیقه باقی‌مانده
        {:else if snapshot.phase === 'upcoming'}
          {countdownLabel(snapshot.starts_at, nowState)} تا شروع
        {:else}
          پایان‌یافته
        {/if}
      </p>
    </div>
    <div class="flex items-center gap-1.5 shrink-0">
      <span class="pill {snapshot.phase === 'live' ? 'pill-ok' : snapshot.phase === 'upcoming' ? 'pill-fox' : 'pill-mut'}">
        {snapshot.phase === 'live' ? 'زنده' : snapshot.phase === 'upcoming' ? 'به‌زودی' : 'پایان'}
      </span>
      {#if onclose}
        <button type="button" class="ghost-btn !min-h-8 !w-8 !p-0" aria-label="بستن اتاق ذکر" onclick={onclose}>
          <Icon name="x" size={14} />
        </button>
      {/if}
    </div>
  </div>

  <div class="flex flex-col items-center gap-3">
    <div class={['relative zikr-ring-wrap', isLive && 'zikr-live']}>
      <svg viewBox="0 0 200 200" class="w-full h-full" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)} aria-label="پیشرفت هم‌ذکری">
        <circle cx="100" cy="100" r={R} fill="none" stroke="var(--line)" stroke-width="10" opacity="0.7" />
        <circle
          cx="100"
          cy="100"
          r={R}
          fill="none"
          stroke="var(--brand)"
          stroke-width="10"
          stroke-linecap="round"
          stroke-dasharray={CIRC}
          stroke-dashoffset={dashOffset}
          transform="rotate(-90 100 100)"
          class="zikr-ring-arc"
        />
      </svg>
      {#key pulse}
        {#if pulse > 0}
          <span class="zikr-pulse" aria-hidden="true"></span>
        {/if}
      {/key}
      <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span class="text-3xl font-extrabold tabular-nums leading-none" style="color: var(--brand);">
          {formatFaNumber(snapshot.total_count)}
        </span>
        <span class="text-[11px] mt-1.5 tabular-nums" style="color: var(--mut);">
          از {formatFaNumber(snapshot.target_count)} {snapshot.unit}
        </span>
        {#if isLive}
          <span class="text-[10px] mt-0.5" style="color: var(--ok);">شمارندهٔ زنده</span>
        {/if}
      </div>
    </div>

    <div class="flex items-center gap-2 flex-wrap justify-center text-xs">
      <span class="pill {snapshot.online_count > 0 ? 'pill-ok' : 'pill-mut'}">
        <span class="live-dot" aria-hidden="true"></span>
        الان {formatFaNumber(snapshot.online_count)} نفر در حال ذکرند
      </span>
      {#if snapshot.my_count > 0}
        <span class="pill pill-fox">سهم شما: {formatFaNumber(snapshot.my_count)}</span>
      {/if}
    </div>
  </div>

  <div class="grid grid-cols-3 gap-2">
    <button
      type="button"
      class="ember-btn col-span-2 w-full"
      disabled={busy || !isLive}
      onclick={() => sayZikr(1)}
    >
      <Icon name="sparkles" size={17} />
      ذکر گفتم
    </button>
    <button
      type="button"
      class="ghost-btn w-full text-xs tabular-nums"
      disabled={busy || !isLive}
      onclick={() => sayZikr(10)}
    >
      +۱۰
    </button>
  </div>

  {#if isOwner && snapshot.phase !== 'ended'}
    <button type="button" class="ghost-btn w-full !min-h-9 text-xs" disabled={busy} onclick={endRoom}>
      پایان اتاق ذکر
    </button>
  {/if}
</section>
