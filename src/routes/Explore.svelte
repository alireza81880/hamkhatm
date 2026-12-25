<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Khatm, type Occasion } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatDeadline } from '../lib/format';
  import { errorText } from '../lib/errors';
  import { countdownLabel } from '../../shared/temporal';
  import MiniRing from '../components/MiniRing.svelte';
  import Icon from '../components/Icon.svelte';

  let loading = $state(true);
  let items = $state<Khatm[]>([]);
  let filterType = $state<string>('');
  let query = $state('');
  let nextOccasion = $state<Occasion | null>(null);

  const filters = [
    { value: '', label: 'همه' },
    { value: 'quran30', label: 'قرآن (جزء)' },
    { value: 'count', label: 'صلوات و ذکر' },
    { value: 'custom_slots', label: 'سفارشی' }
  ];

  const hasFilter = $derived(Boolean(query.trim() || filterType));

  async function loadExplore() {
    loading = true;
    try {
      items = await api.getExplore(filterType, query);
    } catch (err) {
      items = [];
      store.toast(errorText(err, 'اکسپلور بارگذاری نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      loading = false;
    }
  }

  function clearFilters() {
    filterType = '';
    query = '';
    loadExplore();
  }

  onMount(() => {
    loadExplore();
    api
      .getOccasions()
      .then((occ) => (nextOccasion = occ[0] ?? null))
      .catch(() => {});
  });

  function setFilter(val: string) {
    filterType = val;
    loadExplore();
  }

  function typeLabel(t: Khatm['type']) {
    if (t === 'quran30') return 'ختم قرآن';
    if (t === 'count') return 'شمارشی';
    return 'سفارشی';
  }
</script>

<div class="space-y-4 anim-enter">
  <header class="pt-3 flex items-start justify-between gap-2">
    <div>
      <h1 class="page-title">اکسپلور ختم‌ها</h1>
      <p class="text-xs mt-0.5" style="color: var(--mut);">ختم‌های عمومی که منتظر همراهی و تکمیل هستند</p>
    </div>
    <button
      type="button"
      class="ghost-btn !min-h-10 !w-10 !p-0 shrink-0"
      aria-label={store.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
      onclick={() => store.toggleTheme()}
    >
      <Icon name={store.theme === 'dark' ? 'sun' : 'moon'} size={18} />
    </button>
  </header>

  <!-- Next occasion countdown -->
  {#if nextOccasion}
    <button
      type="button"
      class="card-surface card-interactive w-full p-3 flex items-center gap-3 text-right cursor-pointer"
      onclick={() =>
        store.navigate({
          name: 'create',
          templateId: nextOccasion!.template_id,
          title: nextOccasion!.suggested_title,
          niyat: nextOccasion!.suggested_niyat
        })}
    >
      <span class="occ-icon shrink-0">
        <Icon name={nextOccasion.icon} size={18} />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-xs font-extrabold truncate">{nextOccasion.title}</span>
        <span class="block text-[10.5px] mt-0.5" style="color: var(--mut);">{nextOccasion.subtitle}</span>
      </span>
      <span class="pill pill-fox text-[10px] shrink-0">{countdownLabel(nextOccasion.next_at)}</span>
    </button>
  {/if}

  <!-- Search -->
  <form
    class="relative"
    onsubmit={(e) => {
      e.preventDefault();
      loadExplore();
    }}
  >
    <span class="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style="color: var(--mut);">
      <Icon name="search" size={18} />
    </span>
    <input
      type="search"
      class="input-field !pr-10"
      bind:value={query}
      aria-label="جستجوی ختم‌ها"
      placeholder="مثلاً: ختم قرآن شب جمعه"
      oninput={() => loadExplore()}
    />
  </form>

  <!-- Filter chips -->
  <div class="flex gap-2 overflow-x-auto pb-1">
    {#each filters as f}
      <button
        type="button"
        aria-pressed={filterType === f.value}
        class="filter-chip pill cursor-pointer border-0 px-3.5 py-1.5 text-xs font-semibold transition-colors"
        style="
          background: {filterType === f.value ? 'var(--fox)' : 'var(--card)'};
          color: {filterType === f.value ? 'var(--fox-ink)' : 'var(--mut)'};
          border: 1px solid {filterType === f.value ? 'var(--fox)' : 'var(--line)'};
        "
        onclick={() => setFilter(f.value)}
      >
        {f.label}
      </button>
    {/each}
  </div>

  <!-- Results -->
  {#if loading}
    <div class="space-y-3">
      <div class="skeleton h-28 w-full"></div>
      <div class="skeleton h-28 w-full"></div>
    </div>
  {:else if items.length === 0}
    <div class="card-surface p-8 text-center space-y-3">
      <div class="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center" style="background: var(--bg2); color: var(--fox);">
        <Icon name="compass" size={24} />
      </div>
      {#if hasFilter}
        <div class="font-bold text-sm">
          {query.trim() ? `ختمی برای «${query.trim()}» پیدا نشد` : 'ختم عمومی فعالی با این فیلتر پیدا نشد'}
        </div>
        <p class="text-xs m-0" style="color: var(--mut);">
          عبارت دیگری را جستجو کنید یا فیلترها را پاک کنید تا همهٔ ختم‌های عمومی دیده شوند.
        </p>
        <button type="button" class="ghost-btn mt-1 text-xs" onclick={clearFilters}>
          <Icon name="refresh" size={15} />
          پاک کردن فیلترها
        </button>
      {:else}
        <div class="font-bold text-sm">ختم عمومی فعالی پیدا نشد</div>
        <p class="text-xs m-0" style="color: var(--mut);">
          ختم خود را بسازید و گزینهٔ «انتشار در اکسپلور عمومی» را روشن کنید تا بقیه در تکمیل آن کمک کنند.
        </p>
        <button type="button" class="ember-btn mt-1" onclick={() => store.goTab('templates')}>
          <Icon name="plus" size={16} />
          ساخت و انتشار ختم
        </button>
      {/if}
    </div>
  {:else}
    <div class="list-group">
      {#each items as k, i (k.id)}
        <button
          type="button"
          class="list-row card-interactive anim-stagger w-full p-4 text-right cursor-pointer flex-col items-stretch gap-3"
          style="--i: {i};"
          onclick={() => store.navigate({ name: 'khatm', id: k.id })}
        >
          <div class="flex items-start gap-3">
            <MiniRing progress={k.progress} status={k.status} size={58} />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 flex-wrap mb-1">
                <span class="pill pill-fox">{typeLabel(k.type)}</span>
                {#if k.deadline}
                  <span class="pill pill-mut">{formatDeadline(k.deadline)}</span>
                {/if}
              </div>
              <div class="font-extrabold text-sm truncate">{k.title}</div>
              {#if k.niyat}
                <div class="text-xs mt-0.5 truncate" style="color: var(--mut);">نیت: {k.niyat}</div>
              {/if}
            </div>
          </div>

          <div class="pt-2.5 border-t flex items-center justify-between text-xs" style="border-color: var(--line);">
            <span class="tabular-nums" style="color: var(--mut);">
              <strong style="color: var(--txt);">{formatFaNumber(Math.max(0, (k.target_count ?? 0) - (k.done_count ?? 0)))}</strong> {k.unit} باقی‌مانده
              • {formatFaNumber(k.participants ?? 0)} همراه
            </span>
            <span class="font-bold flex items-center gap-1" style="color: var(--fox);">
              کمک و مشارکت
              <Icon name="arrow-left" size={14} />
            </span>
          </div>
        </button>
      {/each}
    </div>
  {/if}
</div>
