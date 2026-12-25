<script lang="ts">
  import { onMount } from 'svelte';
  import { api, type Khatm, type PublicStats, type Claim, type Occasion } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatDeadline } from '../lib/format';
  import { formatJalaliWithTime, countdownLabel } from '../../shared/temporal';
  import Icon from '../components/Icon.svelte';
  import BrandMark from '../components/BrandMark.svelte';
  import MiniRing from '../components/MiniRing.svelte';

  let loading = $state(true);
  let stats = $state<PublicStats | null>(null);
  let myKhatms = $state<Khatm[]>([]);
  let myClaims = $state<Claim[]>([]);
  let occasions = $state<Occasion[]>([]);

  const activeClaims = $derived(myClaims.filter((c) => c.state === 'active' && c.khatm_status === 'open'));
  const nextOccasion = $derived(occasions[0] ?? null);

  const tools = [
    { key: 'tasbih', label: 'تسبیح هپتیک', icon: 'beads', hint: 'شمارش با لرزش' },
    { key: 'recap', label: 'مرور معنوی', icon: 'scroll', hint: 'کارنامهٔ من' },
    { key: 'memorials', label: 'یادبودها', icon: 'candle', hint: 'سالگرد عزیزان' },
    { key: 'recurring', label: 'تکرارشونده', icon: 'calendar', hint: 'هر شب جمعه' }
  ] as const;

  function openTool(key: (typeof tools)[number]['key']) {
    if (key === 'tasbih') store.navigate({ name: 'tasbih' });
    else if (key === 'recap') store.navigate({ name: 'recap' });
    else if (key === 'memorials') store.navigate({ name: 'memorials' });
    else store.navigate({ name: 'recurring' });
  }

  onMount(async () => {
    try {
      const [s, k, c, occ] = await Promise.all([
        api.getStatsPublic().catch(() => null),
        api.getMyKhatms().catch(() => []),
        api.getMyClaims().catch(() => []),
        api.getOccasions().catch(() => [] as Occasion[])
      ]);
      stats = s;
      myKhatms = k;
      myClaims = c;
      occasions = occ;
    } finally {
      loading = false;
    }
  });
</script>

<div class="space-y-5 anim-enter">
  <!-- Header -->
  <header class="flex items-center justify-between pt-3">
    <div class="flex items-center gap-2.5">
      <BrandMark size={40} class="shrink-0" />
      <div>
        <h1 class="text-xl font-extrabold tracking-tight leading-none m-0">هم‌نوا</h1>
        <p class="text-[11.5px] mt-1 m-0" style="color: var(--mut);">ختم و ذکر گروهی، شفاف و بدون شلوغی</p>
      </div>
    </div>
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="ghost-btn !min-h-10 !w-10 !p-0"
        aria-label={store.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
        onclick={() => store.toggleTheme()}
      >
        <Icon name={store.theme === 'dark' ? 'sun' : 'moon'} size={18} />
      </button>
      <button
        type="button"
        class="ghost-btn !min-h-10 !w-10 !p-0"
        aria-label="تنظیمات"
        onclick={() => store.navigate({ name: 'settings' })}
      >
        <Icon name="settings" size={18} />
      </button>
    </div>
  </header>

  <!-- Foxhole-inspired Editorial Hero -->
  <section class="card-surface p-5 sm:p-6">
    <span class="pill pill-fox mb-3">سلام {store.user?.first_name ?? 'دوست گرامی'}</span>
    <h2 class="text-xl font-extrabold leading-snug m-0">
      ختم‌های جمعی را منظم بسازید و لحظه‌ای تکمیل کنید.
    </h2>
    <p class="text-sm mt-2 leading-relaxed m-0" style="color: var(--mut);">
      برای قرآن (بر حسب جزء)، صلوات یا هر ذکر جمعی لینک بسازید، در اکسپلور منتشر کنید و بگذارید همه با یک تپ سهم خود را تایید کنند.
    </p>
    <div class="mt-5 flex gap-2.5">
      <button type="button" class="ember-btn flex-1 fox-glow" onclick={() => store.goTab('templates')}>
        <Icon name="plus" size={18} />
        <span>ساخت ختم</span>
      </button>
      <button type="button" class="ghost-btn flex-1" onclick={() => store.goTab('explore')}>
        <Icon name="compass" size={17} />
        <span>اکسپلور</span>
      </button>
    </div>
  </section>

  <!-- Next occasion -->
  {#if nextOccasion}
    <section class="card-surface p-4 occasion-banner">
      <div class="flex items-start gap-3">
        <div class="occ-icon shrink-0">
          <Icon name={nextOccasion.icon} size={20} />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <strong class="text-sm">{nextOccasion.title}</strong>
            <span class="pill pill-fox text-[10px]">{countdownLabel(nextOccasion.next_at)}</span>
          </div>
          <p class="text-[11px] mt-1 m-0" style="color: var(--mut);">{nextOccasion.subtitle}</p>
          <div class="text-[10.5px] mt-0.5" style="color: var(--mut);">{formatJalaliWithTime(nextOccasion.next_at)}</div>
          <div class="flex flex-wrap gap-2 mt-2.5">
            <button
              type="button"
              class="ember-btn !min-h-9 !px-3 text-[11px]"
              onclick={() =>
                store.navigate({
                  name: 'create',
                  templateId: nextOccasion.template_id,
                  title: nextOccasion.suggested_title,
                  niyat: nextOccasion.suggested_niyat
                })}
            >
              <Icon name="plus" size={14} />
              ساخت ختم مناسبت
            </button>
            <button
              type="button"
              class="ghost-btn !min-h-9 !px-3 text-[11px]"
              onclick={() => store.navigate({ name: 'recurring' })}
            >
              <Icon name="calendar" size={14} />
              تکرارشونده
            </button>
          </div>
        </div>
      </div>
    </section>
  {/if}

  <!-- Quick tools: tasbih, recap, memorials, recurring -->
  <section class="grid grid-cols-4 gap-2" aria-label="ابزارهای معنوی">
    {#each tools as tool (tool.key)}
      <button
        type="button"
        class="card-surface card-interactive quick-tool"
        onclick={() => openTool(tool.key)}
      >
        <span class="quick-tool-icon">
          <Icon name={tool.icon} size={19} />
        </span>
        <span class="text-[11px] font-bold leading-tight">{tool.label}</span>
        <span class="text-[9.5px] leading-tight" style="color: var(--mut);">{tool.hint}</span>
      </button>
    {/each}
  </section>

  <!-- Public aggregate stats -->
  {#if stats}
    <section class="stats-row grid grid-cols-3">
      <div class="stat-cell text-center">
        <div class="text-2xl font-extrabold tabular-nums" style="color: var(--ok);">{formatFaNumber(stats.completed)}</div>
        <div class="text-[11px] font-medium mt-0.5" style="color: var(--mut);">تکمیل‌شده</div>
      </div>
      <div class="stat-cell text-center">
        <div class="text-2xl font-extrabold tabular-nums" style="color: var(--fox);">{formatFaNumber(stats.active)}</div>
        <div class="text-[11px] font-medium mt-0.5" style="color: var(--mut);">در جریان</div>
      </div>
      <div class="stat-cell text-center">
        <div class="text-2xl font-extrabold tabular-nums" style="color: var(--txt);">{formatFaNumber(stats.contributions)}</div>
        <div class="text-[11px] font-medium mt-0.5" style="color: var(--mut);">سهم تاییدشده</div>
      </div>
    </section>
  {/if}

  {#if loading}
    <div class="space-y-3">
      <div class="skeleton h-20 w-full"></div>
      <div class="skeleton h-20 w-full"></div>
    </div>
  {:else}
    {#if activeClaims.length > 0}
      <section class="space-y-2.5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-extrabold">سهم‌های در انتظار تایید شما</h3>
          <button
            type="button"
            class="hover-action text-xs font-semibold bg-transparent border-0 cursor-pointer"
            style="color: var(--fox);"
            onclick={() => store.goTab('me')}
          >
            همه
          </button>
        </div>
        <div class="list-group">
          {#each activeClaims.slice(0, 3) as claim, i (claim.id)}
            <button
              type="button"
              class="list-row card-interactive anim-stagger w-full p-3.5 flex items-center justify-between gap-3 text-right"
              style="--i: {i};"
              onclick={() => store.navigate({ name: 'khatm', id: claim.khatm_id })}
            >
              <div class="min-w-0">
                <div class="font-bold text-sm truncate">{claim.khatm_title ?? 'ختم'}</div>
                <div class="text-xs mt-1 flex items-center gap-2" style="color: var(--mut);">
                  <span class="pill pill-fox">
                    {claim.part_label ?? `${formatFaNumber(claim.pledged)} ${claim.khatm_unit ?? ''}`}
                  </span>
                  {#if claim.khatm_deadline}
                    <span>{formatDeadline(claim.khatm_deadline)}</span>
                  {/if}
                </div>
              </div>
              <Icon name="arrow-left" size={18} />
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <section class="space-y-2.5">
      <h3 class="text-sm font-extrabold">ختم‌های اخیر</h3>

      {#if myKhatms.length === 0}
        <div class="card-surface p-6 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center" style="background: var(--bg2); color: var(--fox);">
            <Icon name="book" size={24} />
          </div>
          <div>
            <p class="font-bold text-sm">هنوز ختمی نساخته‌اید</p>
            <p class="text-xs mt-1" style="color: var(--mut);">از یک قالب آماده شروع کنید یا به اکسپلور سر بزنید.</p>
          </div>
          <button type="button" class="ember-btn" onclick={() => store.goTab('templates')}>
            <Icon name="plus" size={18} />
            انتخاب قالب
          </button>
        </div>
      {:else}
        <div class="list-group">
          {#each myKhatms.slice(0, 5) as k, i (k.id)}
            <button
              type="button"
              class="list-row card-interactive anim-stagger w-full p-3.5 flex items-center gap-3 text-right"
              style="--i: {i};"
              onclick={() => store.navigate({ name: 'khatm', id: k.id })}
            >
              <MiniRing progress={k.progress} status={k.status} />
              <div class="min-w-0 flex-1">
                <div class="font-bold text-sm truncate">{k.title}</div>
                <div class="flex flex-wrap items-center gap-1.5 mt-1">
                  <span class="pill {k.status === 'completed' ? 'pill-ok' : k.status === 'open' ? 'pill-fox' : 'pill-mut'}">
                    {k.status === 'completed' ? 'تکمیل‌شده' : k.status === 'open' ? 'فعال' : 'بسته'}
                  </span>
                  {#if k.is_public}
                    <span class="pill pill-mut">
                      <Icon name="globe" size={11} />
                      اکسپلور
                    </span>
                  {/if}
                </div>
              </div>
              <Icon name="arrow-left" size={18} />
            </button>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
</div>
