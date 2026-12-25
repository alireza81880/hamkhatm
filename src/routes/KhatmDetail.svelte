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
      const ae = err as ApiError;
      errorMsg = ae.message || 'ختم یافت نشد.';
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    loadAll();
  });

  async function shareInvite() {
    if (!detail) return;
    const text = `🌿 دعوت به هم‌ختم\n«${detail.title}»${detail.niyat ? `\nنیت: ${detail.niyat}` : ''}\nسهم خود را از لینک زیر بردارید:`;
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

  async function claimPart(part: Part) {
    if (!detail || !isOpen || busyPartId !== null) return;

    // If user owns this claimed part, allow quick action
    if (part.status !== 'free') {
      if (part.claim_id && (part.claimer_id === store.user?.id || isOwner)) {
        if (part.status === 'claimed' && part.claimer_id === store.user?.id) {
          await markClaimDone(part.claim_id);
        } else if (part.status === 'claimed' && isOwner) {
          const ok = await confirmNative(`سهم «${part.label}» از ${part.claimer_name ?? 'عضو'} آزاد شود؟`);
          if (ok) await releaseClaim(part.claim_id);
        }
      } else {
        store.toast(`${part.label} توسط ${part.claimer_name ?? 'عضو دیگری'} برداشته شده`, 'info');
      }
      return;
    }

    hapticImpact('light');
    busyPartId = part.id;

    // Optimistic update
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
      store.toast(`${part.label} برای شما ثبت شد 🌿`, 'ok');
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      detail = { ...detail, parts: prevParts };
      const ae = err as ApiError;
      store.toast(ae.message || 'خطا در ثبت سهم', 'err');
      await loadAll();
    } finally {
      busyPartId = null;
    }
  }

  async function claimCount() {
    if (!detail || !isOpen || busyAction) return;
    const val = Math.floor(Number(pledgeInput));
    if (!val || val <= 0) {
      store.toast('عدد معتبری وارد کنید', 'err');
      return;
    }

    busyAction = true;
    try {
      await api.createClaim(detail.id, { pledged: val });
      hapticNotify('success');
      store.toast(`تعهد ${formatFaNumber(val)} ${detail.unit} ثبت شد 🌿`, 'ok');
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      store.toast((err as ApiError).message || 'خطا در ثبت تعهد', 'err');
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
      store.toast('انجام سهم ثبت شد؛ قبول باشد 🌿', 'ok');
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      store.toast((err as ApiError).message || 'خطا در ثبت انجام', 'err');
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

<div class="space-y-4">
  <header class="pt-2 flex items-center justify-between gap-2">
    <div class="flex items-center gap-2 min-w-0">
      <button
        type="button"
        class="ghost-btn !min-h-10 !w-10 !p-0 shrink-0"
        aria-label="بازگشت"
        onclick={() => store.back()}
      >
        <Icon name="arrow-right" size={18} />
      </button>
      <h1 class="text-base font-bold truncate">{detail?.title ?? 'جزئیات ختم'}</h1>
    </div>
    {#if detail}
      <button type="button" class="ghost-btn !min-h-10 !px-3 text-xs shrink-0" onclick={shareInvite}>
        <Icon name="share" size={16} />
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
        {detail.status === 'completed' ? 'تکمیل‌شده' : detail.status === 'open' ? 'در حال برگزاری' : detail.status === 'cancelled' ? 'لغوشده' : 'بسته'}
      </span>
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
        {formatFaNumber(detail.participants ?? 0)} نفر
      </span>
    </div>

    {#if detail.description}
      <p class="text-xs leading-relaxed" style="color: var(--mut);">{detail.description}</p>
    {/if}

    <!-- Signature Ring -->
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

      <div class="w-full mt-4 pt-3 border-t flex items-center justify-between gap-2 text-xs" style="border-color: var(--line); color: var(--mut);">
        <button type="button" class="ghost-btn !min-h-9 !px-3 text-xs" onclick={shareInvite}>
          <Icon name="copy" size={14} />
          کپی لینک گروه
        </button>
        <button type="button" class="ghost-btn !min-h-9 !px-3 text-xs" onclick={toggleReminder}>
          <Icon name="bell" size={14} />
          {detail.reminder_enabled ? 'یادآوری روشن' : 'یادآوری'}
        </button>
      </div>
    </section>

    <!-- My active claim banner -->
    {#if myActiveClaim}
      <section class="card-surface p-4 border-2" style="border-color: {myActiveClaim.state === 'done' ? 'var(--ok)' : 'var(--fox)'};">
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="text-xs" style="color: var(--mut);">سهم من</div>
            <div class="font-bold text-sm mt-0.5">
              {#if myActiveClaim.part_id}
                {detail.parts.find((p) => p.id === myActiveClaim.part_id)?.label ?? 'بخش انتخاب‌شده'}
              {:else}
                {formatFaNumber(myActiveClaim.pledged)} {detail.unit}
              {/if}
            </div>
          </div>
          <span class="pill {myActiveClaim.state === 'done' ? 'pill-ok' : 'pill-fox'}">
            {myActiveClaim.state === 'done' ? 'انجام‌شده ✓' : 'فعال'}
          </span>
        </div>

        {#if isOpen}
          <div class="flex gap-2 mt-3">
            {#if myActiveClaim.state === 'active'}
              <button
                type="button"
                class="ember-btn flex-1 !min-h-11"
                disabled={busyAction}
                onclick={() => markClaimDone(myActiveClaim.id, detail?.type === 'count' ? myActiveClaim.pledged : undefined)}
              >
                <Icon name="check" size={16} />
                انجام شد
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
                class="ghost-btn flex-1 !min-h-11 text-xs"
                disabled={busyAction}
                onclick={() => revertClaim(myActiveClaim.id)}
              >
                برگشت به حالت فعال
              </button>
            {/if}
          </div>
        {/if}
      </section>
    {/if}

    <!-- Slots grid OR Count pledge -->
    {#if detail.type === 'count'}
      {#if isOpen}
        <section class="card-surface p-4 space-y-3">
          <h2 class="text-sm font-bold">ثبت تعهد {detail.unit}</h2>
          <div class="flex flex-wrap gap-1.5">
            {#each [10, 100, 500, 1000] as preset}
              <button
                type="button"
                class="pill pill-mut cursor-pointer border-0 tabular-nums"
                onclick={() => (pledgeInput = preset)}
              >
                {formatFaNumber(preset)}
              </button>
            {/each}
          </div>
          <div class="flex gap-2">
            <input
              type="number"
              min="1"
              max="1000000"
              class="input-field flex-1 tabular-nums"
              bind:value={pledgeInput}
              aria-label="تعداد تعهد"
            />
            <button type="button" class="ember-btn shrink-0" disabled={busyAction} onclick={claimCount}>
              ثبت سهم
            </button>
          </div>
        </section>
      {/if}
    {:else}
      <section class="space-y-2.5">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-bold">انتخاب {detail.unit}</h2>
          <div class="flex items-center gap-2 text-[10px]" style="color: var(--mut);">
            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background: var(--line);"></span>آزاد</span>
            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background: var(--fox);"></span>برداشته‌شده</span>
            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background: var(--ok);"></span>انجام‌شده</span>
          </div>
        </div>

        <div class="grid grid-cols-4 min-[480px]:grid-cols-5 sm:grid-cols-6 gap-2">
          {#each detail.parts as part (part.id)}
            <button
              type="button"
              disabled={!isOpen && part.status === 'free'}
              class="slot-tile p-2.5 rounded-xl border text-center cursor-pointer min-h-[54px] flex flex-col items-center justify-center"
              style="
                background: {part.status === 'done'
                  ? 'rgba(61, 220, 151, 0.14)'
                  : part.status === 'claimed'
                    ? 'rgba(255, 138, 61, 0.14)'
                    : 'var(--card)'};
                border-color: {part.claimer_id === store.user?.id
                  ? 'var(--fox2)'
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
                <span class="text-[10px] mt-0.5" style="color: var(--ok);">انجام ✓</span>
              {:else if part.status === 'claimed'}
                <span class="text-[10px] mt-0.5 truncate max-w-full" style="color: var(--fox2);">
                  {part.claimer_id === store.user?.id ? 'شما' : (part.claimer_name ?? 'رزرو')}
                </span>
              {/if}
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <!-- Activity Feed -->
    <section class="card-surface p-4 space-y-3">
      <h2 class="text-sm font-bold">آخرین فعالیت‌ها</h2>
      {#if activity.length === 0}
        <p class="text-xs" style="color: var(--mut);">هنوز فعالیتی ثبت نشده است.</p>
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
        <button type="button" class="ghost-btn text-xs" onclick={closeKhatm}>
          بستن ختم
        </button>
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
