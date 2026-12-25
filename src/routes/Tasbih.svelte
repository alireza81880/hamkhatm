<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { api, type Khatm } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber } from '../lib/format';
  import { errorText } from '../lib/errors';
  import { hapticImpact, hapticNotify } from '../lib/eitaa';
  import Icon from '../components/Icon.svelte';

  interface Props {
    khatmId?: string;
  }
  let { khatmId }: Props = $props();

  const STORAGE_KEY = 'hamkhatm_tasbih_v1';
  const zikrPresets = ['سبحان الله', 'الحمدلله', 'الله اکبر', 'لا اله الا الله', 'صلوات', 'استغفرالله'];
  const targets = [33, 99, 1000];

  let zikrText = $state('سبحان الله');
  let target = $state(33);
  let count = $state(0);
  let busy = $state(false);

  let myKhatms = $state<Khatm[]>([]);
  let claimKhatms = $derived(myKhatms.filter((k) => k.type === 'count' && k.status === 'open'));
  let selectedKhatmId = $state(untrack(() => khatmId ?? ''));

  const selectedKhatm = $derived(claimKhatms.find((k) => k.id === selectedKhatmId) ?? null);
  const progress = $derived(Math.max(0, Math.min(1, count / Math.max(1, target))));
  const completed = $derived(count >= target);
  const R = 84;
  const CIRC = 2 * Math.PI * R;
  const dashOffset = $derived(CIRC * (1 - progress));

  onMount(async () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { zikrText?: string; target?: number; count?: number };
        if (parsed.zikrText) zikrText = parsed.zikrText;
        if (parsed.target && targets.includes(parsed.target)) target = parsed.target;
        if (typeof parsed.count === 'number' && parsed.count >= 0) count = parsed.count;
      }
    } catch { /* ignore */ }

    try {
      myKhatms = await api.getMyKhatms();
      if (!selectedKhatmId && claimKhatms.length > 0) selectedKhatmId = claimKhatms[0].id;
    } catch {
      // Demo or network failure: sync section just stays empty
    }
  });

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ zikrText, target, count }));
    } catch { /* ignore */ }
  }

  function tap() {
    if (completed) {
      hapticImpact('light');
      return;
    }
    count += 1;
    if (count >= target) {
      hapticNotify('success');
      store.toast(`تسبیح ${formatFaNumber(target)} تایی کامل شد؛ قبول باشد 🌿`, 'ok');
    } else {
      hapticImpact('light');
    }
    persist();
  }

  function pickTarget(t: number) {
    hapticImpact('light');
    target = t;
    count = 0;
    persist();
  }

  function pickZikr(z: string) {
    hapticImpact('light');
    zikrText = z;
    persist();
  }

  function resetCount() {
    hapticImpact('light');
    count = 0;
    persist();
  }

  async function syncToKhatm() {
    if (!selectedKhatm || count <= 0 || busy) return;
    busy = true;
    try {
      const res = await api.createClaim(selectedKhatm.id, { pledged: count, confirm_now: true });
      hapticNotify('success');
      if (res.khatm_completed) {
        store.navigate(
          {
            name: 'done',
            id: selectedKhatm.id,
            title: selectedKhatm.title,
            shareUrl: selectedKhatm.share_url,
            participants: (selectedKhatm.participants ?? 0) + 1,
            doneCount: selectedKhatm.target_count ?? count,
            unit: selectedKhatm.unit
          },
          true
        );
        return;
      }
      store.toast(`${formatFaNumber(count)} ${selectedKhatm.unit} در ختم «${selectedKhatm.title}» ثبت شد`, 'ok');
      count = 0;
      persist();
      myKhatms = await api.getMyKhatms();
    } catch (err) {
      hapticNotify('error');
      store.toast(errorText(err, 'شمارش در ختم ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      busy = false;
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
      <h1 class="page-title">تسبیح شمارشگر</h1>
      <p class="text-xs mt-0.5" style="color: var(--mut);">با هر ذکر، لرزش کوتاه و حلقهٔ نورانی</p>
    </div>
  </header>

  <!-- Zikr selection -->
  <section class="card-surface p-4 space-y-2.5">
    <div class="text-xs font-bold">ذکر</div>
    <div class="flex flex-wrap gap-1.5">
      {#each zikrPresets as z}
        <button
          type="button"
          class="pill cursor-pointer px-3 py-1.5 text-xs"
          aria-pressed={zikrText === z}
          onclick={() => pickZikr(z)}
        >
          {z}
        </button>
      {/each}
    </div>
    <input class="input-field text-xs" maxlength="40" bind:value={zikrText} placeholder="مثلاً: یا رحیم" aria-label="ذکر دلخواه" oninput={persist} />
  </section>

  <!-- Tasbih counter -->
  <section class="card-surface p-5 flex flex-col items-center gap-4">
    <div class="flex items-center gap-2" role="group" aria-label="تعداد تسبیح">
      {#each targets as t}
        <button
          type="button"
          class="pill cursor-pointer px-3.5 py-1.5 text-xs tabular-nums"
          aria-pressed={target === t}
          onclick={() => pickTarget(t)}
        >
          {formatFaNumber(t)} تایی
        </button>
      {/each}
    </div>

    <div class={['relative flex flex-col items-center justify-center tasbih-wrap', completed && 'tasbih-complete']}>
      <svg viewBox="0 0 220 220" class="absolute inset-0 w-full h-full" aria-hidden="true">
        <circle cx="110" cy="110" r={R} fill="none" stroke="var(--line)" stroke-width="9" opacity="0.75" />
        <circle
          cx="110"
          cy="110"
          r={R}
          fill="none"
          stroke={completed ? 'var(--ok)' : 'var(--brand)'}
          stroke-width="9"
          stroke-linecap="round"
          stroke-dasharray={CIRC}
          stroke-dashoffset={dashOffset}
          transform="rotate(-90 110 110)"
          class="tasbih-arc"
        />
      </svg>

      <button
        type="button"
        class="tasbih-button"
        aria-label={`ثبت یک ${zikrText}`}
        onclick={tap}
      >
        <span class="text-[11px] font-semibold mb-1" style="color: var(--mut);">{zikrText}</span>
        <span class="text-5xl font-extrabold tabular-nums leading-none" style="color: {completed ? 'var(--ok)' : 'var(--txt)'};">
          {formatFaNumber(count)}
        </span>
        <span class="text-[11px] mt-1.5 tabular-nums" style="color: var(--mut);">
          از {formatFaNumber(target)}
        </span>
      </button>
    </div>

    {#if completed}
      <div class="pill pill-ok">تسبیح کامل شد — قبول باشد 🌿</div>
    {/if}

    <div class="flex items-center gap-2 w-full">
      <button type="button" class="ghost-btn flex-1 text-xs" onclick={resetCount}>
        <Icon name="refresh" size={15} />
        شروع دوباره
      </button>
    </div>
  </section>

  <!-- Sync to group khatm -->
  <section class="card-surface p-4 space-y-3">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-extrabold m-0">ثبت در ختم گروهی</h2>
      <span class="pill pill-fox">{formatFaNumber(count)} شمارش‌شده</span>
    </div>

    {#if claimKhatms.length === 0}
      <p class="text-xs m-0 leading-relaxed" style="color: var(--mut);">
        ختم شمارشیِ فعالی ندارید. یک ختم صلوات یا ذکر بسازید تا شمارش تسبیح را در آن ثبت کنید.
      </p>
      <button type="button" class="ember-btn w-full text-xs" onclick={() => store.goTab('templates')}>
        <Icon name="plus" size={16} />
        ساخت ختم شمارشی
      </button>
    {:else}
      <label class="block text-xs font-bold" for="tasbih-khatm">انتخاب ختم</label>
      <select id="tasbih-khatm" class="input-field text-xs" bind:value={selectedKhatmId}>
        {#each claimKhatms as k (k.id)}
          <option value={k.id}>{k.title} ({formatFaNumber(k.done_count ?? 0)} از {formatFaNumber(k.target_count ?? 0)} {k.unit})</option>
        {/each}
      </select>

      {#if selectedKhatm}
        <p class="text-[11px] m-0" style="color: var(--mut);">
          {formatFaNumber(count)} {selectedKhatm.unit} از شمارش شما به ختم «{selectedKhatm.title}» اضافه می‌شود.
        </p>
      {/if}

      <button
        type="button"
        class="ember-btn w-full text-xs"
        disabled={busy || count <= 0 || !selectedKhatm}
        onclick={syncToKhatm}
      >
        <Icon name="check" size={16} />
        ثبت {formatFaNumber(count)} {selectedKhatm?.unit ?? 'ذکر'} در ختم
      </button>
    {/if}
  </section>
</div>
