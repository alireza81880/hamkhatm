<script lang="ts">
  import { onMount } from 'svelte';
  import {
    api,
    type KhatmDetail,
    type ActivityItem,
    type Part,
    type Claim,
    type ZikrRoom
  } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatDeadline, formatRelativeTime, activityLabel } from '../lib/format';
  import { errorText } from '../lib/errors';
  import { hapticImpact, hapticNotify, confirmNative, shareTextOrUrl, requestWriteAccess } from '../lib/eitaa';
  import type { ShareCardOptions } from '../lib/share-card';
  import { formatJalaliWithTime, nextFridayEvening, countdownLabel } from '../../shared/temporal';
  import KhatmRing from '../components/KhatmRing.svelte';
  import Icon from '../components/Icon.svelte';
  import ShareCardModal from '../components/ShareCardModal.svelte';
  import NiyatWall from '../components/NiyatWall.svelte';
  import ZikrRoomPanel from '../components/ZikrRoomPanel.svelte';

  interface Props {
    id: string;
    chainNext?: number;
  }
  let { id, chainNext }: Props = $props();

  let loading = $state(true);
  let errorMsg = $state('');
  let detail = $state<KhatmDetail | null>(null);
  let activity = $state<ActivityItem[]>([]);
  let busyPartId = $state<number | null>(null);
  let busyAction = $state(false);
  let pledgeInput = $state(100);
  let showReport = $state(false);
  let reportReason = $state('');

  // 1) Niyabat + 2) Niyat wall inputs
  let niyabatInput = $state('');
  let niyatInput = $state('');
  // 5) Chain baton
  let nextNameInput = $state('');

  // Gift card modal
  let giftOptions = $state<ShareCardOptions | null>(null);
  let giftShareText = $state('');
  let giftFileName = $state('hamkhatm-gift.png');
  let pendingDone = $state<{
    name: 'done';
    id: string;
    title: string;
    shareUrl: string;
    participants: number;
    doneCount: number;
    unit: string;
  } | null>(null);

  // 3) Live zikr rooms
  let zikrRooms = $state<ZikrRoom[]>([]);
  let selectedRoom = $state<ZikrRoom | null>(null);
  let showNewRoom = $state(false);
  let roomTitle = $state('');
  let roomTarget = $state(100);
  let roomDuration = $state(60);
  let roomStartMode = $state<'now' | 'friday'>('now');
  let creatingRoom = $state(false);
  let roomError = $state('');

  const isOwner = $derived(Boolean(detail && store.user && detail.owner_id === store.user.id));
  const isOpen = $derived(detail?.status === 'open');
  const myActiveClaim = $derived(detail?.my_claim && detail.my_claim.state !== 'released' ? detail.my_claim : null);

  const chainTargetPart = $derived.by(() => {
    if (!detail || chainNext == null) return null;
    return detail.parts.find((p) => p.idx === chainNext && p.status === 'free') ?? detail.parts.find((p) => p.status === 'free') ?? null;
  });

  const firstFreePart = $derived(detail?.parts.find((p) => p.status === 'free') ?? null);

  async function loadAll() {
    try {
      const [d, a, rooms] = await Promise.all([
        api.getKhatm(id),
        api.getActivity(id, 20),
        api.getZikrRooms(id).catch(() => [] as ZikrRoom[])
      ]);
      detail = d;
      activity = a;
      zikrRooms = rooms;
      if (selectedRoom) {
        selectedRoom = rooms.find((r) => r.id === selectedRoom?.id) ?? null;
      }
      errorMsg = '';
    } catch (err) {
      errorMsg = errorText(err, 'این ختم پیدا نشد یا حذف شده است.');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    loadAll();
  });

  async function shareInvite() {
    if (!detail) return;
    const text = `دعوت به هم‌نوا\n«${detail.title}»${detail.niyat ? `\nنیت: ${detail.niyat}` : ''}\nسهم خود را از لینک زیر بردارید:`;
    const res = await shareTextOrUrl(detail.title, text, detail.share_url);
    if (res === 'cancelled') return;
    if (res === 'copied') {
      hapticNotify('success');
      store.toast('لینک دعوت کپی شد', 'ok');
    } else if (res === 'shared') {
      hapticNotify('success');
    } else {
      store.toast('کپی لینک ممکن نشد. دوباره تلاش کنید.', 'err');
    }
  }

  function buildChainLink(nextIdx?: number): string {
    if (!detail) return '';
    const param = `chain_${detail.id}${nextIdx ? `_${nextIdx}` : ''}`;
    try {
      const u = new URL(detail.share_url, window.location.origin);
      u.search = `?startapp=${encodeURIComponent(param)}&k=${encodeURIComponent(detail.id)}`;
      return u.toString();
    } catch {
      const base = new URL(detail.share_url, window.location.origin);
      base.search = `?startapp=${encodeURIComponent(param)}&k=${encodeURIComponent(detail.id)}`;
      return base.toString();
    }
  }

  async function shareChain(nextName?: string) {
    if (!detail) return;
    const nextIdx = firstFreePart?.idx;
    const link = buildChainLink(nextIdx);
    const who = nextName?.trim();
    const text = `🔗 زنجیرهٔ ختم «${detail.title}»${who ? ` — نوبت ${who}` : ''}\n${nextIdx ? `بخش پیشنهادی: ${firstFreePart?.label}` : 'سهم بعدی'}\nادامهٔ زنجیره را از این لینک بگیرید:`;
    const res = await shareTextOrUrl(detail.title, text, link);
    if (res === 'cancelled') return;
    if (res === 'copied') {
      hapticNotify('success');
      store.toast('لینک زنجیره کپی شد', 'ok');
    } else if (res === 'shared') {
      hapticNotify('success');
    } else {
      store.toast('کپی لینک ممکن نشد. دوباره تلاش کنید.', 'err');
    }
  }

  async function togglePublic() {
    if (!detail || !isOwner) return;
    const next = !detail.is_public;
    try {
      await api.patchKhatm(detail.id, { is_public: next });
      detail = { ...detail, is_public: next };
      store.toast(
        store.profileSource === 'fallback'
          ? 'وضعیت ختم در پیش‌نمایش همین دستگاه تغییر کرد.'
          : next
            ? 'ختم در اکسپلور عمومی نمایش داده می‌شود'
            : 'ختم به حالت خصوصی تغییر کرد',
        'ok'
      );
    } catch (err) {
      store.toast(errorText(err, 'وضعیت انتشار تغییر نکرد. دوباره تلاش کنید.'), 'err');
    }
  }

  function claimMetaPayload() {
    const niyabat_for = niyabatInput.trim();
    const niyat = niyatInput.trim();
    return {
      ...(niyabat_for ? { niyabat_for } : {}),
      ...(niyat ? { niyat } : {})
    };
  }

  async function claimPart(part: Part) {
    if (!detail || !isOpen || busyPartId !== null) return;

    if (part.status !== 'free') {
      if (part.claim_id && part.status === 'claimed' && part.claimer_id === store.user?.id) {
        await markClaimDone(part.claim_id);
      } else if (part.claim_id && part.status === 'claimed' && isOwner) {
        const ok = await confirmNative(`سهم «${part.label}» از ${part.claimer_name ?? 'عضو'} آزاد شود؟`);
        if (ok) await releaseClaim(part.claim_id);
      } else {
        store.toast(`${part.label} توسط ${part.claimer_name ?? 'عضو دیگری'} برداشته شده`, 'info');
      }
      return;
    }

    hapticImpact('light');
    busyPartId = part.id;

    const prevParts = detail.parts;
    const meta = claimMetaPayload();
    detail = {
      ...detail,
      parts: detail.parts.map((p) =>
        p.id === part.id
          ? {
              ...p,
              status: 'claimed',
              claimer_name: store.user?.first_name ?? 'شما',
              claimer_id: store.user?.id,
              niyabat_for: meta.niyabat_for ?? '',
              niyat: meta.niyat ?? ''
            }
          : p
      )
    };

    try {
      await api.createClaim(detail.id, { part_id: part.id, ...meta });
      hapticNotify('success');
      store.toast(`${part.label} برای شما ثبت شد؛ بعد از قرائت تأیید کنید`, 'ok');
      niyabatInput = '';
      niyatInput = '';
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      detail = { ...detail, parts: prevParts };
      store.toast(errorText(err, 'سهم ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
      await loadAll();
    } finally {
      busyPartId = null;
    }
  }

  function openGiftFor(claim: Claim, partLabelOverride?: string) {
    if (!detail) return;
    const niyabat = claim.niyabat_for ?? '';
    if (!niyabat) return;
    const partLabel = partLabelOverride
      ?? (claim.part_id ? detail.parts.find((p) => p.id === claim.part_id)?.label ?? 'سهم' : `${formatFaNumber(claim.pledged)} ${detail.unit}`);
    const giver = store.user?.first_name ?? 'همراه';
    giftFileName = `hamkhatm-gift-${detail.id}.png`;
    giftOptions = {
      kind: 'gift',
      badge: 'هدیهٔ نیابت',
      title: `این ${partLabel} به نیابت از شما خوانده شد 🌿`,
      subtitle: `هدیه‌ای از طرف ${giver} • ختم «${detail.title}»`,
      lines: [
        { label: 'ختم', value: detail.title },
        { label: 'سهم', value: partLabel },
        { label: 'به نیابت از', value: niyabat },
        { label: 'نیت', value: claim.niyat || 'قبول باشد؛ خدا خیرتان دهد' }
      ],
      footer: 'هم‌نوا — ختم و ذکر گروهی'
    };
    giftShareText =
      `🌿 این ${partLabel} از ختم «${detail.title}» به نیابت از ${niyabat} خوانده شد.\n` +
      `قبول باشد؛ خدا خیرتان دهد.\n` +
      detail.share_url;
  }

  function closeGift() {
    giftOptions = null;
    if (pendingDone) {
      const target = pendingDone;
      pendingDone = null;
      store.navigate(target, true);
    }
  }

  async function submitCount(confirmNow: boolean) {
    if (!detail || !isOpen || busyAction) return;
    const val = Math.floor(Number(pledgeInput));
    if (!val || val <= 0) {
      store.toast('تعدادی بزرگ‌تر از صفر وارد کنید.', 'err');
      return;
    }

    busyAction = true;
    const meta = claimMetaPayload();
    try {
      const res = await api.createClaim(detail.id, { pledged: val, confirm_now: confirmNow, ...meta });
      hapticNotify('success');
      niyabatInput = '';
      niyatInput = '';

      if (confirmNow && meta.niyabat_for) {
        openGiftFor(
          { ...res, niyabat_for: meta.niyabat_for, niyat: meta.niyat ?? '' },
          `${formatFaNumber(val)} ${detail.unit}`
        );
      }

      if (res.khatm_completed) {
        const doneRoute = {
          name: 'done' as const,
          id: detail.id,
          title: detail.title,
          shareUrl: detail.share_url,
          participants: (detail.participants ?? 0) + 1,
          doneCount: detail.target_count ?? (detail.done_count ?? 0) + val,
          unit: detail.unit
        };
        if (giftOptions) {
          pendingDone = doneRoute;
          await loadAll();
          return;
        }
        store.navigate(doneRoute, true);
        return;
      }
      store.toast(
        confirmNow
          ? `${formatFaNumber(val)} ${detail.unit} ثبت و تأیید شد؛ قبول باشد`
          : `تعهد ${formatFaNumber(val)} ${detail.unit} ثبت شد`,
        'ok'
      );
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      store.toast(errorText(err, 'سهم ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      busyAction = false;
    }
  }

  async function markClaimDone(claimId: string, doneCount?: number) {
    if (!detail || busyAction) return;
    busyAction = true;
    const claimBefore = myActiveClaim;
    const nextName = nextNameInput.trim();
    const niyabat_for = niyabatInput.trim() || claimBefore?.niyabat_for || '';
    const niyat = niyatInput.trim() || claimBefore?.niyat || '';
    try {
      const res = await api.patchClaim(claimId, {
        state: 'done',
        done_count: doneCount,
        ...(niyabat_for ? { niyabat_for } : {}),
        ...(niyat ? { niyat } : {}),
        ...(nextName ? { next_name: nextName } : {})
      });
      hapticNotify('success');
      niyabatInput = '';
      niyatInput = '';
      nextNameInput = '';

      if (niyabat_for && claimBefore) {
        openGiftFor({ ...claimBefore, niyabat_for, niyat });
      }

      if (res.khatm_completed) {
        const doneRoute = {
          name: 'done' as const,
          id: detail.id,
          title: detail.title,
          shareUrl: detail.share_url,
          participants: detail.participants ?? 1,
          doneCount: detail.target_count ?? detail.done_count ?? 0,
          unit: detail.unit
        };
        if (giftOptions) {
          pendingDone = doneRoute;
          await loadAll();
          return;
        }
        store.navigate(doneRoute, true);
        return;
      }

      store.toast('انجام سهم تأیید شد؛ قبول باشد', 'ok');
      await loadAll();

      if (nextName && !giftOptions) {
        await shareChain(nextName);
      }
    } catch (err) {
      hapticNotify('error');
      store.toast(errorText(err, 'انجام سهم ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      busyAction = false;
    }
  }

  async function releaseClaim(claimId: string) {
    if (!detail || busyAction) return;
    busyAction = true;
    try {
      await api.patchClaim(claimId, { state: 'released' });
      hapticImpact('light');
      store.toast('سهم آزاد شد', 'info');
      await loadAll();
    } catch (err) {
      store.toast(errorText(err, 'سهم آزاد نشد. دوباره تلاش کنید.'), 'err');
    } finally {
      busyAction = false;
    }
  }

  async function revertClaim(claimId: string) {
    if (!detail || busyAction) return;
    busyAction = true;
    try {
      await api.patchClaim(claimId, { state: 'active' });
      store.toast('سهم دوباره در انتظار تأیید است', 'info');
      await loadAll();
    } catch (err) {
      store.toast(errorText(err, 'وضعیت سهم تغییر نکرد. دوباره تلاش کنید.'), 'err');
    } finally {
      busyAction = false;
    }
  }

  async function toggleReminder() {
    if (!detail) return;
    const next = !detail.reminder_enabled;
    if (next && !store.user?.allows_write) {
      await requestWriteAccess();
    }
    try {
      await api.setReminder(detail.id, next);
      detail = { ...detail, reminder_enabled: next };
      store.toast(next ? 'یادآوری این ختم فعال شد' : 'یادآوری غیرفعال شد', 'ok');
    } catch (err) {
      store.toast(errorText(err, 'تنظیم یادآوری تغییر نکرد. دوباره تلاش کنید.'), 'err');
    }
  }

  async function closeKhatm() {
    if (!detail) return;
    const ok = await confirmNative(`ختم «${detail.title}» بسته شود؟ بعد از بستن، سهم جدیدی ثبت نمی‌شود.`);
    if (!ok) return;
    try {
      await api.closeKhatm(detail.id, 'closed');
      store.toast('ختم بسته شد', 'info');
      await loadAll();
    } catch (err) {
      store.toast(errorText(err, 'ختم بسته نشد. دوباره تلاش کنید.'), 'err');
    }
  }

  async function sendReport() {
    if (!detail || reportReason.trim().length < 5) {
      store.toast('دلیل گزارش را کامل‌تر بنویسید؛ حداقل ۵ کاراکتر.', 'err');
      return;
    }
    try {
      await api.submitReport(detail.id, reportReason.trim());
      showReport = false;
      reportReason = '';
      store.toast('گزارش شما ثبت شد؛ بررسی می‌کنیم.', 'ok');
    } catch (err) {
      store.toast(errorText(err, 'گزارش ثبت نشد. دوباره تلاش کنید.'), 'err');
    }
  }

  function onAminUpdate(claimId: string, aminCount: number, amined: boolean) {
    if (!detail) return;
    detail = {
      ...detail,
      parts: detail.parts.map((p) => (p.claim_id === claimId ? { ...p, amin_count: aminCount, amined } : p)),
      my_claim: detail.my_claim?.id === claimId ? { ...detail.my_claim, amin_count: aminCount, amined } : detail.my_claim,
      niyat_wall: detail.niyat_wall?.map((w) => (w.claim_id === claimId ? { ...w, amin_count: aminCount, amined } : w))
    };
  }

  function onRoomChange(room: ZikrRoom) {
    selectedRoom = room;
    zikrRooms = zikrRooms.map((r) => (r.id === room.id ? room : r));
  }

  async function createRoom(e: Event) {
    e.preventDefault();
    if (!detail || creatingRoom) return;
    roomError = '';
    if (roomTitle.trim().length < 2) {
      roomError = 'عنوان اتاق را با حداقل ۲ کاراکتر بنویسید.';
      return;
    }
    creatingRoom = true;
    try {
      const now = Math.floor(Date.now() / 1000);
      const startsAt = roomStartMode === 'friday' ? nextFridayEvening(now) : undefined;
      const room = await api.createZikrRoom(detail.id, {
        title: roomTitle.trim(),
        target_count: Math.max(1, Number(roomTarget) || 100),
        starts_at: startsAt,
        duration_min: roomStartMode === 'friday' ? Math.max(120, Number(roomDuration) || 60) : Number(roomDuration) || 60
      });
      zikrRooms = [room, ...zikrRooms.filter((r) => r.id !== room.id)];
      selectedRoom = room;
      showNewRoom = false;
      roomTitle = '';
      hapticNotify('success');
      store.toast('اتاق هم‌ذکری ساخته شد', 'ok');
    } catch (err) {
      hapticNotify('error');
      roomError = errorText(err, 'اتاق ذکر ساخته نشد. اتصال را بررسی کنید و دوباره تلاش کنید.');
    } finally {
      creatingRoom = false;
    }
  }

  function openNewRoomForm() {
    if (!detail) return;
    if (!roomTitle) roomTitle = `هم‌ذکری ${detail.title}`.slice(0, 60);
    showNewRoom = !showNewRoom;
  }
</script>

<div class="space-y-4 anim-enter">
  <header class="pt-3 flex items-center justify-between gap-2">
    <div class="flex items-center gap-2 min-w-0">
      <button
        type="button"
        class="ghost-btn !min-h-10 !w-10 !p-0 shrink-0"
        aria-label="بازگشت"
        onclick={() => store.back()}
      >
        <Icon name="arrow-right" size={18} />
      </button>
      <h1 class="text-base font-extrabold truncate">{detail?.title ?? 'جزئیات ختم'}</h1>
    </div>
    {#if detail}
      <button type="button" class="ghost-btn !min-h-10 !px-3 text-xs shrink-0" onclick={shareInvite}>
        <Icon name="share" size={15} />
        <span>دعوت</span>
      </button>
    {/if}
  </header>

  {#if loading}
    <div class="space-y-4">
      <div class="skeleton h-64 w-64 rounded-full mx-auto"></div>
      <div class="skeleton h-32 w-full"></div>
    </div>
  {:else if errorMsg || !detail}
    <div class="card-surface p-6 text-center space-y-3">
      <p class="font-bold text-sm" style="color: var(--err);">{errorMsg || 'این ختم پیدا نشد یا حذف شده است.'}</p>
      <button type="button" class="ghost-btn" onclick={() => store.goTab('home')}>بازگشت به خانه</button>
    </div>
  {:else}
    <!-- Chain deep-link banner -->
    {#if chainNext != null}
      <section class="chain-banner p-3.5" role="status">
        <div class="flex items-start gap-2.5">
          <span class="occ-icon shrink-0"><Icon name="link" size={19} /></span>
          <div class="min-w-0">
            <div class="text-xs font-extrabold">زنجیرهٔ امانت به شما رسیده است 🔗</div>
            <p class="text-[11px] mt-1 m-0 leading-relaxed" style="color: var(--mut);">
              {#if chainTargetPart}
                بخش پیشنهادی: <strong style="color: var(--brand);">{chainTargetPart.label}</strong> — با برداشتن آن، زنجیره را ادامه دهید.
              {:else}
                همهٔ بخش‌ها برداشته شده‌اند؛ منتظر تکمیل نهایی باشید.
              {/if}
            </p>
          </div>
        </div>
      </section>
    {/if}

    <!-- Meta pills -->
    <div class="flex flex-wrap items-center gap-2">
      <span class="pill {detail.status === 'completed' ? 'pill-ok' : detail.status === 'open' ? 'pill-fox' : 'pill-mut'}">
        {detail.status === 'completed' ? 'تکمیل‌شده' : detail.status === 'open' ? 'در جریان' : detail.status === 'cancelled' ? 'لغوشده' : 'بسته'}
      </span>
      {#if detail.is_public}
        <span class="pill pill-mut">
          <Icon name="globe" size={11} />
          عمومی (اکسپلور)
        </span>
      {/if}
      {#if detail.niyat}
        <span class="pill pill-mut">نیت: {detail.niyat}</span>
      {/if}
      {#if detail.deadline}
        <span class="pill pill-mut">
          <Icon name="clock" size={12} />
          {formatDeadline(detail.deadline)}
        </span>
      {/if}
      <span class="pill pill-mut">
        <Icon name="users" size={12} />
        {formatFaNumber(detail.participants ?? 0)} همراه
      </span>
    </div>

    {#if detail.description}
      <p class="text-xs leading-relaxed m-0" style="color: var(--mut);">{detail.description}</p>
    {/if}

    <!-- Signature Progress Ring -->
    <section class="card-surface p-5 flex flex-col items-center">
      <KhatmRing
        progress={detail.progress}
        doneCount={detail.done_count ?? 0}
        targetCount={detail.target_count ?? detail.parts.length ?? 1}
        unit={detail.unit}
        parts={detail.parts}
        mode={detail.type}
        completed={detail.status === 'completed'}
      />

      <div class="w-full mt-4 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs" style="border-color: var(--line);">
        <button type="button" class="ghost-btn !min-h-9 !px-3 text-xs" onclick={shareInvite}>
          <Icon name="share" size={14} />
          ارسال دعوت
        </button>
        {#if isOwner}
          <button type="button" class="ghost-btn !min-h-9 !px-3 text-xs" onclick={togglePublic}>
            <Icon name={detail.is_public ? 'globe' : 'lock'} size={14} />
            {detail.is_public ? 'در اکسپلور فعال است' : 'انتشار در اکسپلور'}
          </button>
        {/if}
        <button type="button" class="ghost-btn !min-h-9 !px-3 text-xs" onclick={toggleReminder}>
          <Icon name="bell" size={14} />
          {detail.reminder_enabled ? 'یادآوری روشن' : 'یادآوری'}
        </button>
      </div>
    </section>

    <!-- My active claim banner (quick self-confirm + gift card) -->
    {#if myActiveClaim}
      <section class="card-surface p-4 border-2" style="border-color: {myActiveClaim.state === 'done' ? 'var(--ok)' : 'var(--fox)'};">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs" style="color: var(--mut);">آخرین سهم شما</div>
            <div class="font-extrabold text-sm mt-0.5">
              {#if myActiveClaim.part_id}
                {detail.parts.find((p) => p.id === myActiveClaim.part_id)?.label ?? 'جزء انتخاب‌شده'}
              {:else}
                {formatFaNumber(myActiveClaim.pledged)} {detail.unit}
              {/if}
            </div>
          </div>
          <span class="pill {myActiveClaim.state === 'done' ? 'pill-ok' : 'pill-fox'}">
            {myActiveClaim.state === 'done' ? 'تأییدشده' : 'منتظر تأیید شما'}
          </span>
        </div>

        {#if myActiveClaim.niyabat_for || myActiveClaim.niyat}
          <div class="flex flex-wrap gap-1.5 mt-2">
            {#if myActiveClaim.niyabat_for}
              <span class="pill pill-fox">
                <Icon name="gift" size={12} />
                به نیابت از {myActiveClaim.niyabat_for}
              </span>
            {/if}
            {#if myActiveClaim.niyat}
              <span class="pill pill-mut">نیت: {myActiveClaim.niyat}</span>
            {/if}
          </div>
        {/if}

        {#if isOpen}
          <div class="space-y-2 mt-3">
            {#if myActiveClaim.state === 'active'}
              <div>
                <label class="block text-[11px] font-bold mb-1" for="nextName">
                  <Icon name="link" size={12} class="inline" />
                  نفر بعدی زنجیره (اختیاری)
                </label>
                <input
                  id="nextName"
                  class="input-field text-xs !min-h-10"
                  maxlength="60"
                  bind:value={nextNameInput}
                  placeholder="نام نفر بعدی، مثلاً: مریم"
                />
              </div>
              <div class="flex gap-2">
                <button
                  type="button"
                  class="ok-btn flex-1"
                  disabled={busyAction}
                  onclick={() => markClaimDone(myActiveClaim.id, detail?.type === 'count' ? myActiveClaim.pledged : undefined)}
                >
                  <Icon name="check" size={16} />
                  تأیید انجام
                </button>
                <button
                  type="button"
                  class="ghost-btn !min-h-11 text-xs"
                  disabled={busyAction}
                  onclick={() => releaseClaim(myActiveClaim.id)}
                >
                  رها کردن
                </button>
              </div>
              <p class="text-[11px] m-0 leading-relaxed" style="color: var(--mut);">
                اگر نیابت یا نیتی در کارت «نیابت و نیت» بالا نوشته باشید، همراه همین تأیید ثبت می‌شود.
              </p>
            {:else}
              <div class="flex flex-wrap gap-2">
                {#if myActiveClaim.niyabat_for}
                  <button
                    type="button"
                    class="ember-btn flex-1 !min-h-10 text-xs"
                    onclick={() => openGiftFor(myActiveClaim!)}
                  >
                    <Icon name="gift" size={15} />
                    کارت هدیهٔ نیابت
                  </button>
                {/if}
                <button
                  type="button"
                  class="ghost-btn flex-1 !min-h-10 text-xs"
                  disabled={busyAction}
                  onclick={() => revertClaim(myActiveClaim.id)}
                >
                  برگرداندن به در انتظار
                </button>
              </div>
            {/if}
          </div>
        {:else if myActiveClaim.state === 'done' && myActiveClaim.niyabat_for}
          <button
            type="button"
            class="ember-btn w-full !min-h-10 text-xs mt-3"
            onclick={() => openGiftFor(myActiveClaim!)}
          >
            <Icon name="gift" size={15} />
            کارت هدیهٔ نیابت
          </button>
        {/if}
      </section>
    {/if}

    <!-- 1) Niyabat + 2) Niyat inputs -->
    {#if isOpen}
      <section class="card-surface p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
            <Icon name="gift" size={16} />
            نیابت و نیت (اختیاری)
          </h2>
          <span class="pill pill-mut text-[10px]">هدیهٔ جزء</span>
        </div>
        <div>
          <label class="block text-[11px] font-bold mb-1.5" for="niyabat-input">به نیابت از</label>
          <input
            id="niyabat-input"
            class="input-field text-xs"
            maxlength="60"
            bind:value={niyabatInput}
            placeholder="مثلاً: پدرم، مرحوم حاج حسن"
          />
          <p class="text-[10.5px] mt-1 m-0" style="color: var(--mut);">
            بعد از تکمیل، کارت هدیهٔ تصویری برای همان شخص آماده می‌شود.
          </p>
        </div>
        <div>
          <label class="block text-[11px] font-bold mb-1.5" for="niyat-input">
            نیت کوتاه
            <span class="font-normal" style="color: var(--mut);">(<span class="tabular-nums">{formatFaNumber(niyatInput.length)}</span> از ۸۰)</span>
          </label>
          <input
            id="niyat-input"
            class="input-field text-xs"
            maxlength="80"
            bind:value={niyatInput}
            placeholder="مثلاً: برای شفای مادرم"
          />
        </div>
      </section>
    {/if}

    <!-- Count mode (Salawat/Zikr): NO parts grid, clean direct self-confirm flow -->
    {#if detail.type === 'count'}
      {#if isOpen}
        <section class="card-surface p-5 space-y-4">
          <div>
            <h2 class="text-sm font-extrabold m-0">مشارکت در {detail.unit}</h2>
            <p class="text-xs mt-1 m-0" style="color: var(--mut);">
              مقدار را انتخاب کنید؛ می‌توانید همین الان انجام‌شده ثبت کنید یا برای بعد تعهد دهید.
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            {#each [10, 50, 100, 500, 1000] as preset}
              <button
                type="button"
                class="pill cursor-pointer tabular-nums px-3 py-1.5"
                aria-pressed={pledgeInput === preset}
                onclick={() => (pledgeInput = preset)}
              >
                {formatFaNumber(preset)}
              </button>
            {/each}
          </div>
          <input
            type="number"
            min="1"
            max="1000000"
            class="input-field tabular-nums text-center text-lg font-extrabold"
            bind:value={pledgeInput}
            aria-label="تعداد"
          />
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button type="button" class="ok-btn w-full" disabled={busyAction} onclick={() => submitCount(true)}>
              <Icon name="check" size={17} />
              انجام دادم
            </button>
            <button type="button" class="ember-btn w-full" disabled={busyAction} onclick={() => submitCount(false)}>
              ثبت تعهد برای بعد
            </button>
          </div>
        </section>
      {/if}
    {:else}
      <!-- Slot mode (Quran 30 juz / Custom slots) -->
      <section class="space-y-2.5">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h2 class="text-sm font-extrabold m-0">انتخاب {detail.unit}</h2>
          <div class="flex items-center gap-2.5 text-[10.5px]" style="color: var(--mut);">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full border" style="border-color: var(--line-strong);"></span>آزاد</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full" style="background: var(--fox);"></span>رزرو</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full" style="background: var(--ok);"></span>تأییدشده</span>
          </div>
        </div>

        <div class="grid grid-cols-4 min-[480px]:grid-cols-5 sm:grid-cols-6 gap-2">
          {#each detail.parts as part (part.id)}
            <button
              type="button"
              disabled={!isOpen && part.status === 'free'}
              class={[
                'slot-tile p-2.5 rounded-xl border text-center cursor-pointer min-h-[56px] flex flex-col items-center justify-center',
                chainTargetPart?.id === part.id && 'chain-target'
              ]}
              aria-label={`${part.label}${part.status === 'free' ? ' — آزاد' : part.status === 'done' ? ' — تأییدشده' : ' — رزرو'}`}
              style="
                background: {part.status === 'done'
                  ? 'var(--ok-soft)'
                  : part.status === 'claimed'
                    ? 'var(--fox-soft)'
                    : 'var(--card)'};
                border-color: {chainTargetPart?.id === part.id
                  ? 'var(--brand-neon)'
                  : part.claimer_id === store.user?.id
                    ? 'var(--fox)'
                    : part.status === 'done'
                      ? 'var(--ok)'
                      : part.status === 'claimed'
                        ? 'var(--fox)'
                        : 'var(--line)'};
                opacity: {busyPartId === part.id ? 0.6 : 1};
              "
              onclick={() => claimPart(part)}
            >
              <span class="text-xs font-bold tabular-nums">{part.label}</span>
              {#if part.status === 'done'}
                <span class="text-[10px] font-semibold mt-0.5 inline-flex items-center gap-0.5" style="color: var(--ok);">
                  <Icon name="check" size={11} />
                  تأیید
                </span>
              {:else if part.status === 'claimed'}
                <span class="text-[10px] font-semibold mt-0.5 truncate max-w-full" style="color: var(--fox);">
                  {part.claimer_id === store.user?.id ? 'تأیید کن' : (part.claimer_name ?? 'رزرو')}
                </span>
              {/if}
              {#if part.niyabat_for}
                <span class="text-[9px] mt-0.5 truncate max-w-full" style="color: var(--brand);">🎁 {part.niyabat_for}</span>
              {/if}
              {#if chainTargetPart?.id === part.id}
                <span class="pill pill-fox !text-[9px] !px-1.5 !py-0 mt-1">نوبت شما</span>
              {/if}
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <!-- 2) Niyat wall + Amin -->
    <NiyatWall items={detail.niyat_wall ?? []} unit={detail.unit} onupdate={onAminUpdate} />

    <!-- 5) Chain of trust -->
    {#if (detail.chain && detail.chain.length > 0) || firstFreePart}
      <section class="card-surface p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
            <Icon name="link" size={16} />
            زنجیرهٔ امانت
          </h2>
          {#if isOpen && firstFreePart}
            <button type="button" class="ghost-btn !min-h-8 !px-3 text-[11px]" onclick={() => shareChain()}>
              <Icon name="share" size={13} />
              ارسال لینک زنجیره
            </button>
          {/if}
        </div>

        {#if detail.chain && detail.chain.length > 0}
          <ol class="space-y-2 m-0 p-0 list-none">
            {#each detail.chain as pass (pass.claim_id)}
              <li class="chain-step">
                <span class="chain-node" aria-hidden="true">🔗</span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-bold truncate">
                    {pass.user_name}
                    <span class="font-normal" style="color: var(--mut);">• {pass.part_label ?? 'سهم'}</span>
                  </div>
                  <div class="text-[11px] mt-0.5" style="color: var(--brand);">
                    باتون به <strong>{pass.next_name}</strong> پاس شد
                  </div>
                </div>
                <span class="text-[10px] shrink-0" style="color: var(--mut);">
                  {pass.done_at ? formatRelativeTime(pass.done_at) : ''}
                </span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="text-xs m-0 leading-relaxed" style="color: var(--mut);">
            وقتی سهمی را تأیید کنید، می‌توانید باتون را با نام نفر بعد به او پاس بدهید؛ لینک زنجیره را در چت همان شخص بفرستید.
          </p>
        {/if}

        {#if isOpen && firstFreePart}
          <p class="text-[11px] m-0" style="color: var(--mut);">
            بخش بعدی زنجیره: <strong style="color: var(--txt);">{firstFreePart.label}</strong>
          </p>
        {/if}
      </section>
    {/if}

    <!-- 3) Live zikr rooms -->
    <section class="card-surface p-4 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
            <Icon name="radio" size={16} />
            هم‌ذکری زنده
          </h2>
          <p class="text-[11px] mt-1 m-0" style="color: var(--mut);">
            همه هم‌زمان باز می‌کنند، ذکر می‌گویند؛ فقط آمار تجمیعی نمایش داده می‌شود.
          </p>
        </div>
        <button type="button" class="ghost-btn !min-h-8 !px-3 text-[11px] shrink-0" onclick={openNewRoomForm}>
          <Icon name={showNewRoom ? 'x' : 'plus'} size={13} />
          {showNewRoom ? 'بستن' : 'اتاق جدید'}
        </button>
      </div>

      {#if showNewRoom}
        <form class="space-y-2.5 p-3 rounded-xl" style="background: var(--bg2); border: 1px solid var(--line);" onsubmit={createRoom}>
          <div>
            <label class="block text-[11px] font-bold mb-1" for="room-title">عنوان اتاق</label>
            <input id="room-title" class="input-field text-xs" maxlength="60" bind:value={roomTitle} placeholder="هم‌ذکری شب جمعه" required />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] font-bold mb-1" for="room-target">هدف شمارش</label>
              <input id="room-target" type="number" min="1" max="100000" class="input-field text-xs tabular-nums" bind:value={roomTarget} />
            </div>
            <div>
              <label class="block text-[11px] font-bold mb-1" for="room-duration">مدت (دقیقه)</label>
              <select id="room-duration" class="input-field text-xs" bind:value={roomDuration}>
                <option value={30}>۳۰ دقیقه</option>
                <option value={60}>۱ ساعت</option>
                <option value={120}>۲ ساعت</option>
              </select>
            </div>
          </div>
          <div class="flex gap-1.5">
            <button
              type="button"
              class="visibility-toggle flex-1 rounded-lg py-2 text-[11px] font-bold border cursor-pointer"
              aria-pressed={roomStartMode === 'now'}
              onclick={() => (roomStartMode = 'now')}
            >
              همین حالا
            </button>
            <button
              type="button"
              class="visibility-toggle flex-1 rounded-lg py-2 text-[11px] font-bold border cursor-pointer"
              aria-pressed={roomStartMode === 'friday'}
              onclick={() => (roomStartMode = 'friday')}
            >
              شب جمعهٔ آینده
            </button>
          </div>
          {#if roomStartMode === 'friday'}
            <p class="text-[10.5px] m-0" style="color: var(--mut);">
              شروع: {formatJalaliWithTime(nextFridayEvening(Math.floor(Date.now() / 1000)))} • {countdownLabel(nextFridayEvening(Math.floor(Date.now() / 1000)))}
            </p>
          {/if}
          {#if roomError}
            <div class="p-2.5 rounded-lg text-[11px] font-medium border" style="border-color: var(--err); color: var(--err); background: var(--err-soft);">
              {roomError}
            </div>
          {/if}
          <button type="submit" class="ember-btn w-full !min-h-10 text-xs" disabled={creatingRoom}>
            <Icon name="sparkles" size={15} />
            {creatingRoom ? 'در حال ساخت…' : 'ساخت و شروع اتاق ذکر'}
          </button>
        </form>
      {/if}

      {#if zikrRooms.length > 0}
        <div class="flex gap-1.5 overflow-x-auto pb-1">
          {#each zikrRooms as room (room.id)}
            <button
              type="button"
              class="pill cursor-pointer shrink-0 px-3 py-1.5 text-[11px]"
              aria-pressed={selectedRoom?.id === room.id}
              onclick={() => (selectedRoom = room)}
            >
              {#if room.phase === 'live'}
                <span class="live-dot" aria-hidden="true"></span>
              {/if}
              <span class="max-w-36 truncate">{room.title}</span>
              <span class="tabular-nums">{formatFaNumber(room.total_count)}</span>
            </button>
          {/each}
        </div>
      {:else}
        <p class="text-xs m-0" style="color: var(--mut);">
          هنوز اتاق هم‌ذکری برای این ختم ساخته نشده است.
        </p>
      {/if}

      {#if selectedRoom}
        <ZikrRoomPanel room={selectedRoom} onchange={onRoomChange} onclose={() => (selectedRoom = null)} />
      {/if}
    </section>

    <!-- Activity Feed -->
    <section class="card-surface p-4 space-y-3">
      <h2 class="text-sm font-extrabold m-0">آخرین فعالیت‌ها</h2>
      {#if activity.length === 0}
        <p class="text-xs m-0" style="color: var(--mut);">هنوز فعالیتی ثبت نشده است.</p>
      {:else}
        <ul class="space-y-2.5 m-0 p-0 list-none">
          {#each activity as act}
            <li class="flex items-start justify-between gap-2 text-xs pb-2 border-b last:border-b-0 last:pb-0" style="border-color: var(--line);">
              <span>
                <strong style="color: var(--txt);">{act.user_name}</strong>
                <span style="color: var(--mut);"> {activityLabel(act.kind, act.meta)}</span>
              </span>
              <span class="shrink-0 text-[10px]" style="color: var(--mut);">{formatRelativeTime(act.created_at)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <!-- Owner & Safety Actions -->
    <section class="flex items-center justify-between gap-2 pt-1">
      {#if isOwner && isOpen}
        <button type="button" class="ghost-btn text-xs" onclick={closeKhatm}>بستن ختم</button>
      {:else}
        <span></span>
      {/if}
      <button
        type="button"
        class="text-xs flex items-center gap-1 bg-transparent border-0 cursor-pointer"
        style="color: var(--mut);"
        onclick={() => (showReport = !showReport)}
      >
        <Icon name="flag" size={14} />
        گزارش تخلف
      </button>
    </section>

    {#if showReport}
      <section class="card-surface p-4 space-y-2.5">
        <div class="text-xs font-bold">گزارش محتوای نامناسب</div>
        <textarea class="input-field text-xs" rows="2" bind:value={reportReason} placeholder="مثلاً: محتوای نامناسب در توضیحات"></textarea>
        <div class="flex gap-2">
          <button type="button" class="ember-btn !min-h-10 text-xs" onclick={sendReport}>ثبت گزارش</button>
          <button type="button" class="ghost-btn !min-h-10 text-xs" onclick={() => (showReport = false)}>انصراف</button>
        </div>
      </section>
    {/if}
  {/if}
</div>

<ShareCardModal
  options={giftOptions}
  shareTitle="کارت هدیهٔ نیابت"
  shareText={giftShareText}
  shareUrl={detail?.share_url ?? ''}
  fileName={giftFileName}
  onclose={closeGift}
/>
