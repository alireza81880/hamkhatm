<script lang="ts">
  import { api, type ApiError } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { hapticNotify } from '../lib/eitaa';
  import Icon from '../components/Icon.svelte';

  interface Props {
    templateId: string;
  }
  let { templateId }: Props = $props();

  const tpl = $derived(store.templates.find((t) => t.id === templateId));

  let title = $state('');
  let niyat = $state('');
  let description = $state('');
  let unit = $state('');
  let targetCount = $state(14000);
  let partsCount = $state(12);
  let deadlineDays = $state<number>(0);
  let submitting = $state(false);
  let errorMsg = $state('');

  const niyatPresets = ['شادی روح اموات', 'شفای بیماران', 'تعجیل در فرج امام زمان (عج)', 'رفع حاجت'];

  $effect(() => {
    if (tpl) {
      if (!title) title = tpl.title;
      if (!unit) unit = tpl.unit;
      if (tpl.type === 'count' && tpl.target_count) targetCount = tpl.target_count;
      if (tpl.type === 'custom_slots' && tpl.target_count) partsCount = tpl.target_count;
    }
  });

  async function submit(e: Event) {
    e.preventDefault();
    if (submitting) return;
    errorMsg = '';

    if (title.trim().length < 3) {
      errorMsg = 'عنوان باید حداقل ۳ کاراکتر باشد.';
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
        unit: unit.trim() || undefined,
        target_count: tpl?.type === 'count' ? Number(targetCount) : undefined,
        parts_count: tpl?.type === 'custom_slots' ? Number(partsCount) : undefined
      });
      hapticNotify('success');
      store.toast('ختم ساخته شد! لینک دعوت آماده است 🌿', 'ok');
      store.navigate({ name: 'khatm', id: created.id }, true);
    } catch (err) {
      hapticNotify('error');
      const ae = err as ApiError;
      errorMsg = ae.message || 'خطا در ساخت ختم';
    } finally {
      submitting = false;
    }
  }
</script>

<div class="space-y-4">
  <header class="pt-2 flex items-center gap-2">
    <button
      type="button"
      class="ghost-btn !min-h-10 !w-10 !p-0"
      aria-label="بازگشت"
      onclick={() => store.back()}
    >
      <Icon name="arrow-right" size={18} />
    </button>
    <div>
      <h1 class="text-lg font-bold">ساخت ختم جدید</h1>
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
        <input id="niyat" class="input-field" bind:value={niyat} maxlength="120" placeholder="شادی روح، شفا، حاجت..." />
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

      {#if tpl?.type === 'count'}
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
            <label class="block text-xs font-bold mb-1.5" for="unit">نام هر بخش</label>
            <input id="unit" class="input-field" bind:value={unit} maxlength="20" placeholder="سوره / صفحه / بخش" />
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
        <textarea id="desc" class="input-field" rows="2" maxlength="500" bind:value={description} placeholder="اگر نکته‌ای برای اعضا دارید بنویسید..."></textarea>
      </div>
    </div>

    {#if errorMsg}
      <div class="p-3 rounded-xl text-xs font-medium border" style="border-color: var(--err); color: var(--err); background: rgba(255,107,107,0.08);">
        {errorMsg}
      </div>
    {/if}

    <button type="submit" class="ember-btn w-full fox-glow" disabled={submitting}>
      {submitting ? 'در حال ساخت...' : 'ساخت ختم و دریافت لینک'}
    </button>
  </form>
</div>
