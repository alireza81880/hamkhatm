<script lang="ts">
  import { onDestroy } from 'svelte';
  import { renderShareCard, shareCard, downloadCard, type ShareCardOptions } from '../lib/share-card';
  import { store } from '../lib/store.svelte';
  import { hapticNotify } from '../lib/eitaa';
  import Icon from './Icon.svelte';

  interface Props {
    options: ShareCardOptions | null;
    shareTitle: string;
    shareText: string;
    shareUrl?: string;
    fileName?: string;
    onclose: () => void;
  }

  let { options, shareTitle, shareText, shareUrl = '', fileName = 'hamkhatm-card.png', onclose }: Props = $props();

  let holder = $state<HTMLDivElement | undefined>(undefined);
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let rendering = $state(false);
  let busy = $state(false);
  let errorMsg = $state('');
  let requestSeq = 0;

  $effect(() => {
    const opts = options;
    const el = holder;
    if (!opts || !el) {
      canvasEl = null;
      return;
    }
    const seq = ++requestSeq;
    rendering = true;
    errorMsg = '';
    renderShareCard(opts)
      .then((canvas) => {
        if (seq !== requestSeq) return;
        el.replaceChildren(canvas);
        canvasEl = canvas;
      })
      .catch(() => {
        if (seq === requestSeq) errorMsg = 'ساخت کارت تصویری ممکن نشد.';
      })
      .finally(() => {
        if (seq === requestSeq) rendering = false;
      });
  });

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && options) onclose();
  }

  onDestroy(() => {
    requestSeq += 1;
  });

  async function doShare() {
    if (!canvasEl || busy) return;
    busy = true;
    try {
      const res = await shareCard(canvasEl, {
        fileName,
        title: shareTitle,
        text: shareText,
        url: shareUrl || undefined
      });
      if (res === 'shared') {
        hapticNotify('success');
        store.toast('کارت با شما به اشتراک گذاشته شد', 'ok');
      } else if (res === 'copied') {
        hapticNotify('success');
        store.toast('متن کارت کپی شد؛ می‌توانید در چت بفرستید', 'ok');
      } else {
        store.toast('امکان اشتراک‌گذاری نبود؛ می‌توانید تصویر را دانلود کنید', 'err');
      }
    } finally {
      busy = false;
    }
  }

  function doDownload() {
    if (!canvasEl) return;
    downloadCard(canvasEl, fileName);
    hapticNotify('success');
    store.toast('تصویر کارت آمادهٔ ذخیره شد', 'ok');
  }
</script>

<svelte:window onkeydown={onKey} />

{#if options}
  <div
    class="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-4 modal-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onclose();
    }}
  >
    <div
      class="card-surface w-full max-w-md max-h-[92dvh] overflow-y-auto p-4 space-y-3 modal-panel"
      role="dialog"
      aria-modal="true"
      aria-label={shareTitle}
    >
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-extrabold m-0">{shareTitle}</h2>
        <button type="button" class="ghost-btn !min-h-9 !w-9 !p-0" aria-label="بستن" onclick={onclose}>
          <Icon name="x" size={16} />
        </button>
      </div>

      <div bind:this={holder} class="share-card-frame" aria-live="polite">
        {#if rendering && !canvasEl}
          <div class="skeleton w-full aspect-[3/4]"></div>
        {/if}
        {#if errorMsg}
          <p class="text-xs text-center m-0" style="color: var(--err);">{errorMsg}</p>
        {/if}
      </div>

      <p class="text-xs m-0 leading-relaxed text-center" style="color: var(--mut);">{shareText}</p>

      <div class="grid grid-cols-2 gap-2.5">
        <button type="button" class="ember-btn w-full text-xs" disabled={!canvasEl || busy} onclick={doShare}>
          <Icon name="share" size={16} />
          اشتراک در چت
        </button>
        <button type="button" class="ghost-btn w-full text-xs" disabled={!canvasEl} onclick={doDownload}>
          <Icon name="arrow-down" size={16} />
          دانلود تصویر
        </button>
      </div>
    </div>
  </div>
{/if}
