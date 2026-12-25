<script lang="ts">
  import { formatFaNumber } from '../lib/format';
  import { shareTextOrUrl } from '../lib/eitaa';
  import { store } from '../lib/store.svelte';
  import Icon from '../components/Icon.svelte';

  interface Props {
    id: string;
    title: string;
    shareUrl: string;
    participants: number;
    doneCount: number;
    unit: string;
  }

  let { id, title, shareUrl, participants, doneCount, unit }: Props = $props();

  const colors = ['var(--brand)', '#66B88A', 'var(--ok)', '#A5D7B5', '#C9E6D0'];
  const confetti = Array.from({ length: 18 }, (_, i) => ({
    left: `${(i * 5.6 + 2) % 96}%`,
    delay: `${(i % 6) * 0.12}s`,
    color: colors[i % colors.length]
  }));

  async function shareResult() {
    const text =
      `ختم «${title}» تکمیل شد.\n` +
      `مجموع: ${formatFaNumber(doneCount)} ${unit} با همراهی ${formatFaNumber(participants)} نفر.\n` +
      `قبول باشد؛ خدا خیرتان دهد.\n` +
      shareUrl;
    const res = await shareTextOrUrl(title, text);
    if (res === 'copied') store.toast('متن جشن کپی شد', 'ok');
  }
</script>

<div class="relative overflow-hidden py-8 space-y-5 text-center">
  <!-- Lightweight CSS confetti (<=20 dots) -->
  <div class="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden" aria-hidden="true">
    {#each confetti as dot}
      <span
        class="confetti-dot"
        style="left: {dot.left}; animation-delay: {dot.delay}; background: {dot.color};"
      ></span>
    {/each}
  </div>

  <div class="relative z-10 w-20 h-20 rounded-full mx-auto flex items-center justify-center fox-glow" style="background: rgba(61,220,151,0.16); color: var(--ok);">
    <Icon name="check" size={40} />
  </div>

  <div class="relative z-10 space-y-1.5">
    <h1 class="text-2xl font-bold" style="color: var(--ok);">ختم تکمیل شد</h1>
    <p class="text-base font-bold">{title}</p>
    <p class="text-xs tabular-nums" style="color: var(--mut);">
      {formatFaNumber(doneCount)} {unit} با همراهی {formatFaNumber(participants)} نفر انجام شد
    </p>
  </div>

  <div class="card-surface p-4 text-sm leading-relaxed relative z-10">
    <p class="m-0" style="color: var(--txt);">
      اللَّهُمَّ تَقَبَّلْ مِنَّا هَذَا الْعَمَلَ وَاجْعَلْهُ خَالِصاً لِوَجْهِكَ الْكَرِيمِ.
    </p>
    <p class="text-xs mt-2 m-0" style="color: var(--mut);">
      پروردگارا، این ختم را به کرم خویش بپذیر و اجر همه‌ همراهان را افزون فرما.
    </p>
  </div>

  <div class="flex flex-col gap-2.5 relative z-10">
    <button type="button" class="ember-btn w-full fox-glow" onclick={shareResult}>
      <Icon name="share" size={18} />
      اشتراک نتیجه در گروه
    </button>
    <button type="button" class="ghost-btn w-full" onclick={() => store.navigate({ name: 'khatm', id }, true)}>
      مشاهده صفحه ختم
    </button>
    <button type="button" class="ghost-btn w-full" onclick={() => store.goTab('home')}>
      بازگشت به خانه
    </button>
  </div>
</div>
