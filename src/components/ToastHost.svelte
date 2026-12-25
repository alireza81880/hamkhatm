<script lang="ts">
  import { store } from '../lib/store.svelte';
</script>

{#if store.toasts.length > 0}
  <div
    class="fixed left-4 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-md mx-auto"
    style="bottom: calc(var(--safe-bottom) + 68px);"
    aria-live="polite"
  >
    {#each store.toasts as t (t.id)}
      <div
        class="px-4 py-3 rounded-xl text-sm font-medium shadow-lg border text-center"
        style="
          background: var(--card);
          border-color: {t.kind === 'ok' ? 'var(--ok)' : t.kind === 'err' ? 'var(--err)' : 'var(--line)'};
          color: {t.kind === 'ok' ? 'var(--ok)' : t.kind === 'err' ? 'var(--err)' : 'var(--txt)'};
        "
      >
        {t.message}
      </div>
    {/each}
  </div>
{/if}
