<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type KhatmDetail, type ActivityItem, type Part, type ApiError } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatDeadline, formatRelativeTime, activityLabel } from '../lib/format';
  import { hapticImpact, hapticNotify, confirmNative, shareTextOrUrl, requestWriteAccess } from '../lib/eitaa';
  import KhatmRing from '../components/KhatmRing.svelte';
  import Icon from '../components/Icon.svelte';

  interface Props {
    id: string;
  }
  let { id }: Props = $props();

  let loading = $state(true);
  let errorMsg = $state('');
  let detail = $state<KhatmDetail | null>(null);
  let activity = $state<ActivityItem[]>([]);
  let busyPartId = $state<number | null>(null);
  let busyAction = $state(false);
  let pledgeInput = $state(100);
  let showReport = $state(false);
  let reportReason = $state('');

  const isOwner = $derived(Boolean(detail && store.user && detail.owner_id === store.user.id));
  const isOpen = $derived(detail?.status === 'open');
  const myActiveClaim = $derived(detail?.my_claim && detail.my_claim.state !== 'released' ? detail.my_claim : null);

  async function loadAll() {
    errorMsg = '';
    try {
      const [d, a] = await Promise.all([api.getKhatm(id), api.getActivity(id, 20)]);
      detail = d;
      activity = a;
    } catch (err) {
      errorMsg = (err as ApiError).message || 'ختم یافت نشد.';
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
    if (res === 'copied') {
      hapticNotify('success');
      store.toast('لینک دعوت کپی شد', 'ok');
    } else if (res === 'shared') {
      hapticNotify('success');
    } else {
      store.toast('امکان کپی لینک نبود', 'err');
    }
  }

  async function togglePublic() {
    if (!detail || !isOwner) return;
    const next = !detail.is_public;
    try {
      await api.patchKhatm(detail.id, { is_public: next });
      detail = { ...detail, is_public: next };
      store.toast(next ? 'ختم در اکسپلور عمومی نمایش داده می‌شود' : 'ختم به حالت خصوصی تغییر کرد', 'ok');
    } catch (err) {
      store.toast((err as ApiError).message || 'خطا در تغییر وضعیت انتشار', 'err');
    }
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
    detail = {
      ...detail,
      parts: detail.parts.map((p) =>
        p.id === part.id ? { ...p, status: 'claimed', claimer_name: store.user?.first_name ?? 'شما', claimer_id: store.user?.id } : p
      )
    };

    try {
      await api.createClaim(detail.id, { part_id: part.id });
      hapticNotify('success');
      store.toast(`${part.label} برای شما ثبت شد؛ بعد از قرائت تایید کنید`, 'ok');
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      detail = { ...detail, parts: prevParts };
      store.toast((err as ApiError).message || 'خطا در ثبت سهم', 'err');
      await loadAll();
    } finally {
      busyPartId = null;
    }
  }

  async function submitCount(confirmNow: boolean) {
    if (!detail || !isOpen || busyAction) return;
    const val = Math.floor(Number(pledgeInput));
    if (!val || val <= 0) {
      store.toast('عدد معتبری وارد کنید', 'err');
      return;
    }

    busyAction = true;
    try {
      const res = await api.createClaim(detail.id, { pledged: val, confirm_now: confirmNow });
      hapticNotify('success');
      if (res.khatm_completed) {
        store.navigate(
          {
            name: 'done',
            id: detail.id,
            title: detail.title,
            shareUrl: detail.share_url,
            participants: (detail.participants ?? 0) + 1,
            doneCount: detail.target_count ?? (detail.done_count ?? 0) + val,
            unit: detail.unit
          },
          true
        );
        return;
      }
      store.toast(
        confirmNow
          ? `${formatFaNumber(val)} ${detail.unit} ثبت و تایید شد؛ قبول باشد`
          : `تعهد ${formatFaNumber(val)} ${detail.unit} ثبت شد`,
        'ok'
      );
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      store.toast((err as ApiError).message || 'خطا در ثبت سهم', 'err');
    } finally {
      busyAction = false;
    }
  }

  async function markClaimDone(claimId: string, doneCount?: number) {
    if (!detail || busyAction) return;
    busyAction = true;
    try {
      const res = await api.patchClaim(claimId, { state: 'done', done_count: doneCount });
      hapticNotify('success');
      if (res.khatm_completed) {
        store.navigate(
          {
            name: 'done',
            id: detail.id,
            title: detail.title,
            shareUrl: detail.share_url,
            participants: detail.participants ?? 1,
            doneCount: detail.target_count ?? detail.done_count ?? 0,
            unit: detail.unit
          },
          true
        );
        return;
      }
      store.toast('انجام سهم تایید شد؛ قبول باشد', 'ok');
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      store.toast((err as ApiError).message || 'خطا در تایید انجام', 'err');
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
      store.toast((err as ApiError).message || 'خطا در رهاسازی سهم', 'err');
    } finally {
      busyAction = false;
    }
  }

  async function revertClaim(claimId: string) {
    if (!detail || busyAction) return;
    busyAction = true;
    try {
      await api.patchClaim(claimId, { state: 'active' });
      store.toast('وضعیت سهم به فعال برگشت', 'info');
      await loadAll();
    } catch (err) {
      store.toast((err as ApiError).message || 'خطا در تغییر وضعیت', 'err');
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
    } catch {
      store.toast('خطا در تغییر تنظیم یادآوری', 'err');
    }
  }

  async function closeKhatm() {
    if (!detail) return;
    const ok = await confirmNative('آیا از بستن این ختم مطمئن هستید؟');
    if (!ok) return;
    try {
      await api.closeKhatm(detail.id, 'closed');
      store.toast('ختم بسته شد', 'info');
      await loadAll();
    } catch (err) {
      store.toast((err as ApiError).message || 'خطا در بستن ختم', 'err');
    }
  }

  async function sendReport() {
    if (!detail || reportReason.trim().length < 5) {
      store.toast('لطفاً دلیل گزارش را کامل‌تر بنویسید', 'err');
      return;
    }
    try {
      await api.submitReport(detail.id, reportReason.trim());
      showReport = false;
      reportReason = '';
      store.toast('گزارش شما ثبت شد', 'ok');
    } catch (err) {
      store.toast((err as ApiError).message || 'خطا در ثبت گزارش', 'err');
    }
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
      <p class="font-bold text-sm" style="color: var(--err);">{errorMsg || 'ختم یافت نشد'}</p>
      <button type="button" class="ghost-btn" onclick={() => store.goTab('home')}>بازگشت به خانه</button>
    </div>
  {:else}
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
          <Icon name="copy" size={14} />
          کپی لینک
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

    <!-- My active claim banner (quick self-confirm) -->
    {#if myActiveClaim}
      <section class="card-surface p-4 border-2" style="border-color: {myActiveClaim.state === 'done' ? 'var(--ok)' : 'var(--fox)'};">
        <div class="flex items-center justify-between gap-2">
          <div>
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
            {myActiveClaim.state === 'done' ? 'تاییدشده' : 'منتظر تایید شما'}
          </span>
        </div>

        {#if isOpen}
          <div class="flex gap-2 mt-3">
            {#if myActiveClaim.state === 'active'}
              <button
                type="button"
                class="ok-btn flex-1"
                disabled={busyAction}
                onclick={() => markClaimDone(myActiveClaim.id, detail?.type === 'count' ? myActiveClaim.pledged : undefined)}
              >
                <Icon name="check" size={16} />
                تایید انجام
              </button>
              <button
                type="button"
                class="ghost-btn !min-h-11 text-xs"
                disabled={busyAction}
                onclick={() => releaseClaim(myActiveClaim.id)}
              >
                رها کردن
              </button>
            {:else}
              <button
                type="button"
                class="ghost-btn flex-1 !min-h-10 text-xs"
                disabled={busyAction}
                onclick={() => revertClaim(myActiveClaim.id)}
              >
                برگشت به حالت در انتظار
              </button>
            {/if}
          </div>
        {/if}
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
                style="
                  background: {pledgeInput === preset ? 'var(--fox)' : 'var(--bg2)'};
                  color: {pledgeInput === preset ? 'var(--fox-ink)' : 'var(--txt)'};
                  border: 1px solid {pledgeInput === preset ? 'var(--fox)' : 'var(--line)'};
                "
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
              انجام دادم و تایید می‌کنم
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
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-extrabold m-0">انتخاب {detail.unit}</h2>
          <div class="flex items-center gap-2.5 text-[10.5px]" style="color: var(--mut);">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full border" style="border-color: var(--line-strong);"></span>آزاد</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full" style="background: var(--fox);"></span>رزرو</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full" style="background: var(--ok);"></span>تاییدشده</span>
          </div>
        </div>

        <div class="grid grid-cols-4 min-[480px]:grid-cols-5 sm:grid-cols-6 gap-2">
          {#each detail.parts as part (part.id)}
            <button
              type="button"
              disabled={!isOpen && part.status === 'free'}
              class="slot-tile p-2.5 rounded-xl border text-center cursor-pointer min-h-[56px] flex flex-col items-center justify-center"
              style="
                background: {part.status === 'done'
                  ? 'var(--ok-soft)'
                  : part.status === 'claimed'
                    ? 'var(--fox-soft)'
                    : 'var(--card)'};
                border-color: {part.claimer_id === store.user?.id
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
                  تایید
                </span>
              {:else if part.status === 'claimed'}
                <span class="text-[10px] font-semibold mt-0.5 truncate max-w-full" style="color: var(--fox);">
                  {part.claimer_id === store.user?.id ? 'تایید کن' : (part.claimer_name ?? 'رزرو')}
                </span>
              {/if}
            </button>
          {/each}
        </div>
      </section>
    {/if}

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
        <textarea class="input-field text-xs" rows="2" bind:value={reportReason} placeholder="دلیل گزارش را بنویسید..."></textarea>
        <div class="flex gap-2">
          <button type="button" class="ember-btn !min-h-10 text-xs" onclick={sendReport}>ثبت گزارش</button>
          <button type="button" class="ghost-btn !min-h-10 text-xs" onclick={() => (showReport = false)}>انصراف</button>
        </div>
      </section>
    {/if}
  {/if}
</div>
