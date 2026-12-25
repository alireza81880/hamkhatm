<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Template } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber } from '../lib/format';
  import { errorText } from '../lib/errors';
  import Icon from '../components/Icon.svelte';

  let loading = $state(true);
  let items = $state<Template[]>([]);

  onMount(async () => {
    if (store.templates.length > 0) {
      items = store.templates;
      loading = false;
      return;
    }
    try {
      const data = await api.getTemplates();
      store.templates = data;
      items = data;
    } catch (err) {
      store.toast(errorText(err, 'قالب‌ها بارگذاری نشدند. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      loading = false;
    }
  });

  function badgeFor(type: Template['type']) {
    if (type === 'quran30') return { label: '۳۰ جزء', cls: 'pill-fox' };
    if (type === 'count') return { label: 'شمارشی', cls: 'pill-ok' };
    return { label: 'سفارشی', cls: 'pill-mut' };
  }
</script>

<div class="space-y-4">
  <header class="pt-2">
    <h1 class="page-title">انتخاب قالب ختم</h1>
    <p class="text-xs mt-1" style="color: var(--mut);">یک قالب آماده انتخاب کنید تا هدف جمعی را بسازید.</p>
  </header>

  {#if loading}
    <div class="space-y-3">
      <div class="skeleton h-24 w-full"></div>
      <div class="skeleton h-24 w-full"></div>
      <div class="skeleton h-24 w-full"></div>
    </div>
  {:else}
    <div class="list-group">
      {#each items as tpl, i (tpl.id)}
        <button
          type="button"
          class="list-row card-interactive anim-stagger w-full p-4 text-right items-start"
          style="--i: {i};"
          onclick={() => store.navigate({ name: 'create', templateId: tpl.id })}
        >
          <div
            class="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center"
            style="background: var(--bg2); color: var(--fox);"
          >
            <Icon name={tpl.type === 'quran30' ? 'book' : tpl.type === 'count' ? 'sparkles' : 'grid'} size={22} />
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-sm">{tpl.title}</span>
              <span class="pill {badgeFor(tpl.type).cls}">{badgeFor(tpl.type).label}</span>
            </div>
            <p class="text-xs mt-1 leading-relaxed" style="color: var(--mut);">{tpl.description}</p>
            {#if tpl.target_count}
              <div class="text-[11px] mt-2 tabular-nums" style="color: var(--mut);">
                پیش‌فرض: {formatFaNumber(tpl.target_count)} {tpl.unit}
              </div>
            {/if}
          </div>
        </button>
      {/each}
    </div>
  {/if}
</div>
