<script lang="ts">
  import { formatFaNumber } from '../lib/format';
  import { shareTextOrUrl } from '../lib/eitaa';
  import { store } from '../lib/store.svelte';
  import { formatJalali } from '../../shared/temporal';
  import type { ShareCardOptions } from '../lib/share-card';
  import ShareCardModal from '../components/ShareCardModal.svelte';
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

  let certOptions = $state<ShareCardOptions | null>(null);
  const certShareText = $derived(
    `📜 گواهی تکمیل ختم «${title}»\n` +
      `${formatFaNumber(doneCount)} ${unit} با همراهی ${formatFaNumber(participants)} نفر.\n` +
      `قبول باشد؛ خدا خیرتان دهد.\n` +
      shareUrl
  );

  function openCertificate() {
    certOptions = {
      kind: 'certificate',
      badge: 'گواهی تکمیل ختم',
      title: `ختم «${title}» تکمیل شد`,
      subtitle: `با همراهی ${formatFaNumber(participants)} نفر`,
      lines: [
        { label: 'عنوان ختم', value: title },
        { label: 'مجموع', value: `${formatFaNumber(doneCount)} ${unit}` },
        { label: 'همراهان', value: `${formatFaNumber(participants)} نفر` },
        { label: 'تاریخ تکمیل', value: formatJalali(Math.floor(Date.now() / 1000)) }
      ],
      footer: 'هم‌نوا — ختم و ذکر گروهی'
    };
  }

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
    const res = await shareTextOrUrl(title, text, shareUrl);
    if (res === 'copied') store.toast('متن جشن کپی شد؛ در گروه بفرستید', 'ok');
    else if (res === 'failed') store.toast('اشتراک‌گذاری ممکن نشد. دوباره تلاش کنید.', 'err');
    else if (res === 'shared') store.toast('نتیجه در گروه به اشتراک گذاشته شد', 'ok');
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
اللَّهُمَّ، تَقَبَّلْ مِنَّا هَذَا الْعَمَلَ بِرَحْمَتِكَ.
    </p>
    <p class="text-xs mt-2 m-0" style="color: var(--mut);">
      پروردگارا، این کار را بپذیر. اجر همهٔ همراهان را افزون فرما.
    </p>
  </div>

  <div class="flex flex-col gap-2.5 relative z-10">
    <button type="button" class="ember-btn w-full fox-glow" onclick={shareResult}>
      <Icon name="share" size={18} />
      اشتراک نتیجه در گروه
    </button>
    <button type="button" class="ghost-btn w-full" onclick={openCertificate}>
      <Icon name="scroll" size={18} />
      ساخت گواهی تکمیل
    </button>
    <button type="button" class="ghost-btn w-full" onclick={() => store.navigate({ name: 'khatm', id }, true)}>
      مشاهده صفحه ختم
    </button>
    <button type="button" class="ghost-btn w-full" onclick={() => store.goTab('home')}>
      بازگشت به خانه
    </button>
  </div>
</div>

<ShareCardModal
  options={certOptions}
  shareTitle="گواهی تکمیل ختم"
  shareText={certShareText}
  shareUrl={shareUrl}
  fileName={`hamkhatm-certificate-${id}.png`}
  onclose={() => (certOptions = null)}
/>
