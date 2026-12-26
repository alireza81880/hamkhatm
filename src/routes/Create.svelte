<script lang="ts">
  import { untrack } from 'svelte';
  import { api } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { errorText } from '../lib/errors';
  import { hapticNotify } from '../lib/eitaa';
  import Icon from '../components/Icon.svelte';

  interface Props {
    templateId: string;
    title?: string;
    niyat?: string;
  }
  let { templateId, title: initialTitle, niyat: initialNiyat }: Props = $props();

  const tpl = $derived(store.templates.find((t) => t.id === templateId));

  let title = $state(untrack(() => initialTitle ?? ''));
  let niyat = $state(untrack(() => initialNiyat ?? ''));
  let description = $state('');
  let unit = $state('');
  let targetCount = $state(14000);
  let partsCount = $state(12);
  let deadlineDays = $state<number>(0);
  let isPublic = $state(true);
  let submitting = $state(false);
  let errorMsg = $state('');
  let titleInitialized = false;

  const niyatPresets = ['شادی روح اموات', 'شفای بیماران', 'تعجیل در فرج امام زمان (عج)', 'رفع حاجت'];

  $effect(() => {
    if (tpl) {
      if (!titleInitialized) {
        titleInitialized = true;
        if (!initialTitle) title = tpl.title;
      }
      if (tpl.type === 'quran30') {
        unit = 'جزء';
      } else if (!unit) {
        unit = tpl.unit;
      }
      if (tpl.type === 'count' && tpl.target_count) targetCount = tpl.target_count;
      if (tpl.type === 'custom_slots' && tpl.target_count) partsCount = tpl.target_count;
    }
  });

  async function submit(e: Event) {
    e.preventDefault();
    if (submitting) return;
    errorMsg = '';

    if (title.trim().length < 3) {
      errorMsg = 'عنوان را با حداقل ۳ کاراکتر بنویسید.';
      return;
    }

    submitting = true;
    try {
      const deadline = deadlineDays > 0 ? Math.floor(Date.now() / 1000) + deadlineDays * 86400 : null;
      const created = await api.createKhatm({
        template_id: templateId,
        title: title.trim(),
        niyat: niyat.trim(),
        description: description.trim(),
        deadline,
        unit: tpl?.type === 'quran30' ? 'جزء' : (unit.trim() || undefined),
        target_count: tpl?.type === 'count' ? Number(targetCount) : undefined,
        parts_count: tpl?.type === 'custom_slots' ? Number(partsCount) : undefined,
        is_public: isPublic
      });
      hapticNotify('success');
      store.toast(
        store.profileSource === 'fallback'
          ? 'ختم در پیش‌نمایش همین دستگاه ساخته شد.'
          : isPublic
            ? 'ختم ساخته شد و در اکسپلور منتشر شد'
            : 'ختم خصوصی ساخته شد',
        'ok'
      );
      store.navigate({ name: 'khatm', id: created.id }, true);
    } catch (err) {
      hapticNotify('error');
      errorMsg = errorText(err, 'ختم ساخته نشد. اتصال را بررسی کنید و دوباره تلاش کنید.');
    } finally {
      submitting = false;
    }
  }
</script>

<div class="space-y-4 anim-enter">
  <header class="pt-3 flex items-center gap-2.5">
    <button
      type="button"
      class="ghost-btn !min-h-10 !w-10 !p-0"
      aria-label="بازگشت"
      onclick={() => store.back()}
    >
      <Icon name="arrow-right" size={18} />
    </button>
    <div>
      <h1 class="page-title">ساخت ختم جدید</h1>
      <p class="text-xs" style="color: var(--mut);">{tpl?.title ?? 'قالب انتخاب‌شده'}</p>
    </div>
  </header>

  <form class="space-y-4" onsubmit={submit}>
    <div class="card-surface p-4 space-y-4">
      <div>
        <label class="block text-xs font-bold mb-1.5" for="title">عنوان ختم</label>
        <input id="title" class="input-field" bind:value={title} maxlength="80" placeholder="مثلاً: ختم قرآن شب جمعه" required />
      </div>

      <div>
        <label class="block text-xs font-bold mb-1.5" for="niyat">نیت (اختیاری)</label>
        <input id="niyat" class="input-field" bind:value={niyat} maxlength="120" placeholder="مثلاً: شادی روح اموات" />
        <div class="flex flex-wrap gap-1.5 mt-2">
          {#each niyatPresets as preset}
            <button
              type="button"
              class="pill pill-mut cursor-pointer border-0"
              onclick={() => (niyat = preset)}
            >
              {preset}
            </button>
          {/each}
        </div>
      </div>

      {#if tpl?.type === 'quran30'}
        <div class="rounded-xl p-3 text-xs flex items-center justify-between" style="background: var(--bg2);">
          <span style="color: var(--mut);">ساختار ختم قرآن</span>
          <strong style="color: var(--fox);">۳۰ جزء (واحد: جزء)</strong>
        </div>
      {:else if tpl?.type === 'count'}
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold mb-1.5" for="targetCount">تعداد هدف</label>
            <input id="targetCount" type="number" min="1" max="10000000" class="input-field tabular-nums" bind:value={targetCount} />
          </div>
          <div>
            <label class="block text-xs font-bold mb-1.5" for="unit">واحد</label>
            <input id="unit" class="input-field" bind:value={unit} maxlength="20" placeholder="صلوات / ذکر" />
          </div>
        </div>
      {:else if tpl?.type === 'custom_slots'}
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold mb-1.5" for="partsCount">تعداد بخش‌ها</label>
            <input id="partsCount" type="number" min="2" max="100" class="input-field tabular-nums" bind:value={partsCount} />
          </div>
          <div>
            <label class="block text-xs font-bold mb-1.5" for="unit">واحد هر بخش</label>
            <input id="unit" class="input-field" bind:value={unit} maxlength="20" placeholder="سوره / صفحه / جزء" />
          </div>
        </div>
      {/if}

      <div>
        <label class="block text-xs font-bold mb-1.5" for="deadline">مهلت تکمیل</label>
        <select id="deadline" class="input-field" bind:value={deadlineDays}>
          <option value={0}>بدون مهلت مشخص</option>
          <option value={1}>۱ روز (۲۴ ساعت)</option>
          <option value={3}>۳ روز</option>
          <option value={7}>یک هفته</option>
          <option value={14}>دو هفته</option>
          <option value={30}>یک ماه</option>
          <option value={40}>چهل روز (چله)</option>
        </select>
      </div>

      <div>
        <label class="block text-xs font-bold mb-1.5" for="desc">توضیحات (اختیاری)</label>
        <textarea id="desc" class="input-field" rows="2" maxlength="500" bind:value={description} placeholder="مثلاً: هر شب ساعت ۲۱"></textarea>
      </div>

      <!-- Explore Visibility Toggle -->
      <button
        type="button"
        aria-pressed={isPublic}
        class="visibility-toggle w-full rounded-xl p-3.5 border flex items-center justify-between gap-3 text-right cursor-pointer transition-colors"
        style="
          background: {isPublic ? 'var(--fox-soft)' : 'var(--bg)'};
          border-color: {isPublic ? 'var(--fox)' : 'var(--line)'};
        "
        onclick={() => (isPublic = !isPublic)}
      >
        <div class="flex items-center gap-2.5">
          <span style="color: {isPublic ? 'var(--fox)' : 'var(--mut)'};">
            <Icon name={isPublic ? 'globe' : 'lock'} size={18} />
          </span>
          <div>
            <div class="text-xs font-bold">انتشار در اکسپلور عمومی</div>
            <div class="text-[11px]" style="color: var(--mut);">
              {#if store.profileSource === 'fallback'}
                {isPublic ? 'در پیش‌نمایش، فقط روی همین دستگاه دیده می‌شود' : 'فقط با لینک همین پیش‌نمایش باز می‌شود'}
              {:else}
                {isPublic ? 'همه می‌توانند این ختم را ببینند و در تکمیل آن کمک کنند' : 'فقط با لینک دعوت قابل دسترسی است'}
              {/if}
            </div>
          </div>
        </div>
        <span class="pill {isPublic ? 'pill-fox' : 'pill-mut'}">{isPublic ? 'عمومی' : 'خصوصی'}</span>
      </button>
    </div>

    {#if errorMsg}
      <div class="p-3 rounded-xl text-xs font-medium border" style="border-color: var(--err); color: var(--err); background: var(--err-soft);">
        {errorMsg}
      </div>
    {/if}

    <button type="submit" class="ember-btn w-full fox-glow" disabled={submitting}>
      {submitting ? 'در حال ساخت…' : 'ساخت ختم'}
    </button>
  </form>
</div>
