<script lang="ts">
  import { onMount } from 'svelte';
  import {
    api,
    type Occasion,
    type RecurrenceFrequency,
    type RecurringKhatm,
    type Template
  } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber } from '../lib/format';
  import { errorText } from '../lib/errors';
  import { formatJalaliWithTime, countdownLabel, RECURRENCE_LABELS, FA_DIGITS } from '../../shared/temporal';
  import { hapticNotify, confirmNative } from '../lib/eitaa';
  import Icon from '../components/Icon.svelte';

  let loading = $state(true);
  let occasions = $state<Occasion[]>([]);
  let items = $state<RecurringKhatm[]>([]);
  let templates = $state<Template[]>([]);

  let templateId = $state('tpl_salawat');
  let title = $state('');
  let niyat = $state('');
  let frequency = $state<RecurrenceFrequency>('weekly_friday');
  let isPublic = $state(false);
  let submitting = $state(false);
  let errorMsg = $state('');
  let busyId = $state<string | null>(null);
  let formEl = $state<HTMLElement | undefined>(undefined);

  const toFa = (n: number) => String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

  async function loadAll() {
    try {
      const [occ, rec, tpls] = await Promise.all([
        api.getOccasions().catch(() => [] as Occasion[]),
        api.getRecurring().catch(() => [] as RecurringKhatm[]),
        store.templates.length > 0 ? Promise.resolve(store.templates) : api.getTemplates().catch(() => [] as Template[])
      ]);
      occasions = occ;
      items = rec;
      templates = tpls;
      if (tpls.length > 0 && !tpls.some((t) => t.id === templateId)) templateId = tpls[0].id;
    } catch (err) {
      store.toast(errorText(err, 'ختم‌های تکرارشونده بارگذاری نشدند. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    loadAll();
  });

  const previewNext = $derived.by(() => {
    // Client-side preview of the next run (server recomputes on save)
    const now = Math.floor(Date.now() / 1000);
    if (frequency === 'weekly_friday') {
      const d = new Date(now * 1000);
      const delta = (4 - d.getDay() + 7) % 7;
      const c = new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, 20, 0, 0, 0);
      if (Math.floor(c.getTime() / 1000) <= now) c.setDate(c.getDate() + 7);
      return Math.floor(c.getTime() / 1000);
    }
    if (frequency === 'daily') {
      const c = new Date(now * 1000);
      c.setHours(20, 0, 0, 0);
      if (Math.floor(c.getTime() / 1000) <= now) c.setDate(c.getDate() + 1);
      return Math.floor(c.getTime() / 1000);
    }
    return now + 30 * 86400;
  });

  function pickOccasion(o: Occasion, asRecurring: boolean) {
    hapticNotify('success');
    if (!asRecurring) {
      store.navigate({
        name: 'create',
        templateId: o.template_id,
        title: o.suggested_title,
        niyat: o.suggested_niyat
      });
      return;
    }
    templateId = o.template_id;
    title = o.suggested_title;
    niyat = o.suggested_niyat;
    frequency = o.weekly ? 'weekly_friday' : 'monthly';
    formEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function createRecurring(e: Event) {
    e.preventDefault();
    if (submitting) return;
    errorMsg = '';
    if (title.trim().length < 3) {
      errorMsg = 'عنوان را با حداقل ۳ کاراکتر بنویسید.';
      return;
    }
    submitting = true;
    try {
      const tpl = templates.find((t) => t.id === templateId);
      await api.createRecurring({
        template_id: templateId,
        title: title.trim(),
        niyat: niyat.trim(),
        frequency,
        unit: tpl?.unit,
        target_count: tpl?.type === 'count' ? (tpl.target_count ?? undefined) : undefined,
        parts_count: tpl?.type === 'custom_slots' ? (tpl.target_count ?? undefined) : undefined,
        is_public: isPublic
      });
      hapticNotify('success');
      store.toast(`ختم تکرارشونده ثبت شد (${RECURRENCE_LABELS[frequency]})`, 'ok');
      title = '';
      niyat = '';
      await loadAll();
    } catch (err) {
      hapticNotify('error');
      errorMsg = errorText(err, 'ختم تکرارشونده ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.');
    } finally {
      submitting = false;
    }
  }

  async function toggleItem(item: RecurringKhatm) {
    if (busyId) return;
    busyId = item.id;
    try {
      const res = await api.patchRecurring(item.id, { enabled: !item.enabled });
      items = items.map((it) => (it.id === item.id ? { ...it, enabled: res.enabled, next_run_at: res.next_run_at } : it));
      store.toast(res.enabled ? 'ختم تکرارشونده فعال شد' : 'ختم تکرارشونده متوقف شد', 'ok');
    } catch (err) {
      store.toast(errorText(err, 'وضعیت ختم تکرارشونده تغییر نکرد. دوباره تلاش کنید.'), 'err');
    } finally {
      busyId = null;
    }
  }

  async function removeItem(item: RecurringKhatm) {
    const ok = await confirmNative(`ختم تکرارشوندهٔ «${item.title}» حذف شود؟ دیگر به‌صورت خودکار ساخته نمی‌شود.`);
    if (!ok) return;
    busyId = item.id;
    try {
      await api.deleteRecurring(item.id);
      items = items.filter((it) => it.id !== item.id);
      store.toast('ختم تکرارشونده حذف شد', 'info');
    } catch (err) {
      store.toast(errorText(err, 'حذف انجام نشد. دوباره تلاش کنید.'), 'err');
    } finally {
      busyId = null;
    }
  }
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
      <h1 class="page-title">ختم‌های تکرارشونده</h1>
      <p class="text-xs mt-0.5" style="color: var(--mut);">مناسبت‌ها را از دست ندهید؛ هم‌نوا در زمان مقرر ختم را خودکار می‌سازد.</p>
    </div>
  </header>

  {#if loading}
    <div class="space-y-3">
      <div class="skeleton h-24 w-full"></div>
      <div class="skeleton h-24 w-full"></div>
    </div>
  {:else}
    <!-- Occasions -->
    <section class="space-y-2.5">
      <h2 class="text-sm font-extrabold m-0">مناسبت‌های پیش‌رو</h2>
      {#if occasions.length === 0}
        <div class="card-surface p-4 text-xs text-center" style="color: var(--mut);">مناسبت پیش‌رویی در این روزها نیست.</div>
      {:else}
        <div class="space-y-2">
          {#each occasions.slice(0, 5) as occ (occ.key)}
            <article class="card-surface p-3.5 flex items-start gap-3">
              <div class="occ-icon shrink-0">
                <Icon name={occ.icon} size={20} />
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <strong class="text-sm">{occ.title}</strong>
                  <span class="pill pill-fox text-[10px]">{countdownLabel(occ.next_at)}</span>
                </div>
                <p class="text-[11px] mt-0.5 m-0" style="color: var(--mut);">{occ.subtitle}</p>
                <div class="text-[10.5px] mt-1" style="color: var(--mut);">{formatJalaliWithTime(occ.next_at)}</div>
                <div class="flex flex-wrap gap-2 mt-2.5">
                  <button
                    type="button"
                    class="ghost-btn !min-h-8 !px-3 text-[11px]"
                    onclick={() => pickOccasion(occ, false)}
                  >
                    <Icon name="plus" size={13} />
                    ساخت ختم مناسبت
                  </button>
                  <button
                    type="button"
                    class="ghost-btn !min-h-8 !px-3 text-[11px]"
                    onclick={() => pickOccasion(occ, true)}
                  >
                    <Icon name="calendar" size={13} />
                    ختم تکرارشونده
                  </button>
                </div>
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </section>

    <!-- Create form -->
    <section class="card-surface p-4 space-y-3" bind:this={formEl}>
      <div>
        <h2 class="text-sm font-extrabold m-0">ساخت ختم تکرارشونده</h2>
        <p class="text-[11px] mt-1 m-0" style="color: var(--mut);">
          مثال: «هر شب جمعه، ختم صلوات خانوادگی» — در زمان تعیین‌شده خودکار ساخته و به شما اطلاع داده می‌شود.
        </p>
      </div>

      <form class="space-y-3" onsubmit={createRecurring}>
        <div>
          <label class="block text-xs font-bold mb-1.5" for="rec-template">قالب</label>
          <select id="rec-template" class="input-field text-xs" bind:value={templateId}>
            {#each templates as t (t.id)}
              <option value={t.id}>{t.title}</option>
            {/each}
          </select>
        </div>

        <div>
          <label class="block text-xs font-bold mb-1.5" for="rec-title">عنوان ختم</label>
          <input id="rec-title" class="input-field" maxlength="80" bind:value={title} placeholder="مثلاً: ختم صلوات شب جمعه" required />
        </div>

        <div>
          <label class="block text-xs font-bold mb-1.5" for="rec-niyat">نیت (اختیاری)</label>
          <input id="rec-niyat" class="input-field" maxlength="120" bind:value={niyat} placeholder="مثلاً: شادی روح اموات" />
        </div>

        <div>
          <label class="block text-xs font-bold mb-1.5" for="rec-freq">تکرار</label>
          <select id="rec-freq" class="input-field text-xs" bind:value={frequency}>
            <option value="weekly_friday">{RECURRENCE_LABELS.weekly_friday} (پنجشنبه ساعت ۲۰)</option>
            <option value="daily">{RECURRENCE_LABELS.daily} (ساعت ۲۰)</option>
            <option value="monthly">{RECURRENCE_LABELS.monthly} (اول هر ماه شمسی)</option>
          </select>
          <p class="text-[11px] mt-1.5 m-0" style="color: var(--mut);">
            اجرای بعدی: {formatJalaliWithTime(previewNext)} • {countdownLabel(previewNext)}
          </p>
        </div>

        <button
          type="button"
          class="visibility-toggle w-full rounded-xl p-3 border flex items-center justify-between gap-3 text-right cursor-pointer"
          aria-pressed={isPublic}
          onclick={() => (isPublic = !isPublic)}
        >
          <span class="text-xs font-bold">انتشار هر ختم ساخته‌شده در اکسپلور عمومی</span>
          <span class="pill {isPublic ? 'pill-fox' : 'pill-mut'}">{isPublic ? 'عمومی' : 'خصوصی'}</span>
        </button>

        {#if errorMsg}
          <div class="p-3 rounded-xl text-xs font-medium border" style="border-color: var(--err); color: var(--err); background: var(--err-soft);">
            {errorMsg}
          </div>
        {/if}

        <button type="submit" class="ember-btn w-full fox-glow" disabled={submitting}>
          <Icon name="calendar" size={17} />
          {submitting ? 'در حال ثبت…' : 'فعال‌سازی ختم تکرارشونده'}
        </button>
      </form>
    </section>

    <!-- My recurring list -->
    <section class="space-y-2.5">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-extrabold m-0">ختم‌های تکرارشوندهٔ من</h2>
        <span class="pill pill-mut">{toFa(items.length)} مورد</span>
      </div>

      {#if items.length === 0}
        <div class="card-surface p-5 text-center text-xs" style="color: var(--mut);">
          هنوز ختم تکرارشونده‌ای نساخته‌اید؛ از فرم بالا یکی بسازید تا در زمان مقرر خودکار آماده شود.
        </div>
      {:else}
        <div class="list-group">
          {#each items as item (item.id)}
            <div class="list-row !cursor-default items-start flex-col gap-2">
              <div class="flex items-start justify-between gap-2 w-full">
                <div class="min-w-0">
                  <div class="font-bold text-sm truncate">{item.title}</div>
                  <div class="flex flex-wrap items-center gap-1.5 mt-1">
                    <span class="pill pill-fox text-[10px]">{RECURRENCE_LABELS[item.frequency]}</span>
                    <span class="pill {item.enabled ? 'pill-ok' : 'pill-mut'} text-[10px]">
                      {item.enabled ? 'فعال' : 'متوقف'}
                    </span>
                    {#if item.template_title}
                      <span class="text-[10.5px] truncate" style="color: var(--mut);">{item.template_title}</span>
                    {/if}
                  </div>
                </div>
                <button
                  type="button"
                  class="ghost-btn !min-h-8 !w-8 !p-0 shrink-0"
                  aria-label="حذف"
                  disabled={busyId === item.id}
                  onclick={() => removeItem(item)}
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>

              <div class="text-[11px] leading-relaxed w-full" style="color: var(--mut);">
                {#if item.enabled}
                  اجرای بعدی: <strong style="color: var(--txt);">{formatJalaliWithTime(item.next_run_at)}</strong>
                  • {countdownLabel(item.next_run_at)}
                {:else}
                  این ختم تکرارشونده متوقف است.
                {/if}
                {#if item.last_run_at}
                  <div>آخرین اجرا: {formatJalaliWithTime(item.last_run_at)}</div>
                {/if}
              </div>

              <div class="flex gap-2 w-full">
                <button
                  type="button"
                  class="ghost-btn flex-1 !min-h-9 text-xs"
                  disabled={busyId === item.id}
                  aria-pressed={item.enabled}
                  onclick={() => toggleItem(item)}
                >
                  <Icon name={item.enabled ? 'pause' : 'play'} size={14} />
                  {item.enabled ? 'توقف موقت' : 'فعال‌سازی'}
                </button>
                {#if item.last_khatm_id}
                  <button
                    type="button"
                    class="ghost-btn flex-1 !min-h-9 text-xs"
                    onclick={() => store.navigate({ name: 'khatm', id: item.last_khatm_id! })}
                  >
                    <Icon name="book" size={14} />
                    آخرین ختم ساخته‌شده
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
</div>
