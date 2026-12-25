<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Memorial } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { errorText } from '../lib/errors';
  import { hapticNotify, confirmNative } from '../lib/eitaa';
  import {
    formatJalali,
    countdownLabel,
    dateInputToUnix,
    unixToDateInput,
    toFaDigits
  } from '../../shared/temporal';
  import Icon from '../components/Icon.svelte';

  const relations = ['پدر', 'مادر', 'همسر', 'فرزند', 'خواهر', 'برادر', 'دوست', 'استاد', 'سایر'];

  let loading = $state(true);
  let items = $state<Memorial[]>([]);
  let busyId = $state<string | null>(null);

  let name = $state('');
  let relation = $state('پدر');
  let dateInput = $state(unixToDateInput(Math.floor(Date.now() / 1000)));
  let notifyEnabled = $state(true);
  let submitting = $state(false);
  let errorMsg = $state('');

  async function loadAll() {
    try {
      items = await api.getMemorials();
    } catch (err) {
      store.toast(errorText(err, 'یادبودها بارگذاری نشدند. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    loadAll();
  });

  async function createMemorial(e: Event) {
    e.preventDefault();
    if (submitting) return;
    errorMsg = '';
    if (name.trim().length < 2) {
      errorMsg = 'نام را با حداقل ۲ کاراکتر بنویسید.';
      return;
    }
    const ts = dateInputToUnix(dateInput);
    if (!ts) {
      errorMsg = 'تاریخ سالگرد را انتخاب کنید.';
      return;
    }
    submitting = true;
    try {
      const created = await api.createMemorial({
        name: name.trim(),
        relation: relation.trim(),
        memorial_date: ts,
        notify_enabled: notifyEnabled
      });
      items = [created, ...items];
      hapticNotify('success');
      store.toast(`یادبود «${created.name}» ثبت شد`, 'ok');
      name = '';
    } catch (err) {
      hapticNotify('error');
      errorMsg = errorText(err, 'یادبود ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.');
    } finally {
      submitting = false;
    }
  }

  async function toggleNotify(item: Memorial) {
    if (busyId) return;
    busyId = item.id;
    try {
      await api.patchMemorial(item.id, { notify_enabled: !item.notify_enabled });
      items = items.map((m) => (m.id === item.id ? { ...m, notify_enabled: !m.notify_enabled } : m));
      store.toast(!item.notify_enabled ? 'یادآوری سالگرد روشن شد' : 'یادآوری سالگرد خاموش شد', 'ok');
    } catch (err) {
      store.toast(errorText(err, 'وضعیت یادآوری تغییر نکرد. دوباره تلاش کنید.'), 'err');
    } finally {
      busyId = null;
    }
  }

  async function makeKhatm(item: Memorial) {
    if (busyId) return;
    busyId = item.id;
    try {
      const created = await api.createMemorialKhatm(item.id);
      hapticNotify('success');
      store.toast(`ختم یادبود «${item.name}» ساخته شد`, 'ok');
      store.navigate({ name: 'khatm', id: created.id });
    } catch (err) {
      store.toast(errorText(err, 'ختم یادبود ساخته نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      busyId = null;
    }
  }

  async function removeMemorial(item: Memorial) {
    const ok = await confirmNative(`یادبود «${item.name}» حذف شود؟ این کار برگشت‌پذیر نیست.`);
    if (!ok) return;
    busyId = item.id;
    try {
      await api.deleteMemorial(item.id);
      items = items.filter((m) => m.id !== item.id);
      store.toast(`یادبود «${item.name}» حذف شد`, 'info');
    } catch (err) {
      store.toast(errorText(err, 'یادبود حذف نشد. دوباره تلاش کنید.'), 'err');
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
      <h1 class="page-title">یادبود و سالگرد</h1>
      <p class="text-xs mt-0.5" style="color: var(--mut);">در سالگرد عزیزان، ختم یادبود خودکار آماده می‌شود.</p>
    </div>
  </header>

  <section class="card-surface p-4 text-center space-y-2">
    <div class="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center" style="background: var(--brand-soft); color: var(--brand);">
      <Icon name="candle" size={24} />
    </div>
    <p class="text-xs leading-relaxed m-0" style="color: var(--mut);">
      «یاد عزیزان با خواندن قرآن و صلوات زنده می‌ماند.»
    </p>
    <p class="text-xs leading-relaxed m-0" style="color: var(--mut);">
      تاریخ سالگرد را ثبت کنید تا هر سال در همان روز، ختم یادبود برایتان آماده شود.
    </p>
  </section>

  <!-- Add form -->
  <section class="card-surface p-4 space-y-3">
    <h2 class="text-sm font-extrabold m-0">ثبت یادبود جدید</h2>
    <form class="space-y-3" onsubmit={createMemorial}>
      <div>
        <label class="block text-xs font-bold mb-1.5" for="mem-name">نام عزیز</label>
        <input id="mem-name" class="input-field" maxlength="50" bind:value={name} placeholder="مثلاً: حاج حسن" required />
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label class="block text-xs font-bold mb-1.5" for="mem-relation">نسبت</label>
          <select id="mem-relation" class="input-field text-xs" bind:value={relation}>
            {#each relations as rel}
              <option value={rel}>{rel}</option>
            {/each}
          </select>
        </div>
        <div>
          <label class="block text-xs font-bold mb-1.5" for="mem-date">تاریخ سالگرد</label>
          <input id="mem-date" type="date" class="input-field text-xs" bind:value={dateInput} required />
        </div>
      </div>

      <p class="text-[11px] m-0" style="color: var(--mut);">
        سالگرد بر اساس تقویم شمسی: <strong style="color: var(--txt);">{formatJalali(dateInputToUnix(dateInput) ?? Math.floor(Date.now() / 1000))}</strong>
      </p>

      <button
        type="button"
        class="visibility-toggle w-full rounded-xl p-3 border flex items-center justify-between gap-3 text-right cursor-pointer"
        aria-pressed={notifyEnabled}
        onclick={() => (notifyEnabled = !notifyEnabled)}
      >
        <span class="text-xs font-bold">ساخت خودکار ختم در سالگرد و اطلاع‌رسانی</span>
        <span class="pill {notifyEnabled ? 'pill-fox' : 'pill-mut'}">{notifyEnabled ? 'روشن' : 'خاموش'}</span>
      </button>

      {#if errorMsg}
        <div class="p-3 rounded-xl text-xs font-medium border" style="border-color: var(--err); color: var(--err); background: var(--err-soft);">
          {errorMsg}
        </div>
      {/if}

      <button type="submit" class="ember-btn w-full fox-glow" disabled={submitting}>
        <Icon name="plus" size={17} />
        {submitting ? 'در حال ثبت…' : 'ثبت یادبود'}
      </button>
    </form>
  </section>

  <!-- List -->
  <section class="space-y-2.5">
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-extrabold m-0">یادبودهای من</h2>
      <span class="pill pill-mut">{toFaDigits(items.length)} مورد</span>
    </div>

    {#if loading}
      <div class="space-y-3">
        <div class="skeleton h-24 w-full"></div>
        <div class="skeleton h-24 w-full"></div>
      </div>
    {:else if items.length === 0}
      <div class="card-surface p-5 text-center text-xs" style="color: var(--mut);">
        هنوز یادبودی ثبت نشده است.
      </div>
    {:else}
      <div class="list-group">
        {#each items as item (item.id)}
          <div class="list-row !cursor-default items-start flex-col gap-2.5">
            <div class="flex items-start justify-between gap-2 w-full">
              <div class="flex items-start gap-2.5 min-w-0">
                <span class="occ-icon shrink-0">
                  <Icon name="candle" size={18} />
                </span>
                <div class="min-w-0">
                  <div class="font-bold text-sm truncate">
                    {item.name}
                    {#if item.relation}
                      <span class="pill pill-mut text-[10px] mr-1">{item.relation}</span>
                    {/if}
                  </div>
                  <div class="text-[11px] mt-1" style="color: var(--mut);">
                    سالگرد: {formatJalali(item.anniversary_at)} • {countdownLabel(item.anniversary_at)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                class="ghost-btn !min-h-8 !w-8 !p-0 shrink-0"
                aria-label="حذف یادبود"
                disabled={busyId === item.id}
                onclick={() => removeMemorial(item)}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>

            <div class="flex flex-wrap gap-2 w-full">
              <button
                type="button"
                class="ghost-btn flex-1 !min-h-9 text-xs"
                disabled={busyId === item.id}
                aria-pressed={item.notify_enabled}
                onclick={() => toggleNotify(item)}
              >
                <Icon name={item.notify_enabled ? 'bell' : 'bell'} size={14} />
                {item.notify_enabled ? 'یادآوری سالگرد روشن' : 'یادآوری سالگرد خاموش'}
              </button>
              <button
                type="button"
                class="ember-btn flex-1 !min-h-9 text-xs"
                disabled={busyId === item.id}
                onclick={() => makeKhatm(item)}
              >
                <Icon name="book" size={14} />
                ساخت ختم یادبود
              </button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</div>
