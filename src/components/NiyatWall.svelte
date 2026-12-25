<script lang="ts">
  import { api, type NiyatWallItem } from '../lib/api';
  import { store } from '../lib/store.svelte';
  import { formatFaNumber, formatRelativeTime } from '../lib/format';
  import { errorText } from '../lib/errors';
  import { hapticImpact, hapticNotify } from '../lib/eitaa';
  import Icon from './Icon.svelte';

  interface Props {
    items: NiyatWallItem[];
    unit: string;
    onupdate?: (claimId: string, aminCount: number, amined: boolean) => void;
  }

  let { items, unit, onupdate }: Props = $props();
  let busyId = $state<string | null>(null);

  async function amin(item: NiyatWallItem) {
    if (busyId) return;
    hapticImpact('light');
    busyId = item.claim_id;
    try {
      const res = await api.aminClaim(item.claim_id);
      onupdate?.(item.claim_id, res.amin_count, res.amined);
      hapticNotify('success');
      if (res.already) store.toast('قبلاً به این نیت آمین گفته‌ایت', 'info');
    } catch (err) {
      hapticNotify('error');
      store.toast(errorText(err, 'آمین ثبت نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'), 'err');
    } finally {
      busyId = null;
    }
  }
</script>

<section class="card-surface p-4 space-y-3">
  <div class="flex items-start justify-between gap-2">
    <div>
      <h2 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
        <span aria-hidden="true">🤲</span>
        دیوار نیت
      </h2>
      <p class="text-[11px] mt-1 m-0" style="color: var(--mut);">
        به‌جای کامنت، برای نیت همدیگر «آمین» بگویید.
      </p>
    </div>
    <span class="pill pill-mut">{formatFaNumber(items.length)} مشارکت</span>
  </div>

  {#if items.length === 0}
    <p class="text-xs m-0" style="color: var(--mut);">
      هنوز نیتی ثبت نشده است؛ اولین نفر باشید و نیت خود را کنار سهمتان بنویسید.
    </p>
  {:else}
    <ul class="space-y-2.5 m-0 p-0 list-none">
      {#each items as item (item.claim_id)}
        <li class="niyat-item">
          <div class="flex items-start gap-2.5">
            <span class="niyat-avatar" aria-hidden="true">{item.user_name.slice(0, 1)}</span>
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                  <strong class="text-xs truncate">{item.user_name}</strong>
                  <span class="pill {item.state === 'done' ? 'pill-ok' : 'pill-fox'} !text-[10px]">
                    {item.part_label ?? `${formatFaNumber(item.done || item.pledged)} ${unit}`}
                  </span>
                  {#if item.state === 'done'}
                    <span class="text-[10px]" style="color: var(--ok);">تأیید شد ✓</span>
                  {/if}
                </div>
                <span class="text-[10px] shrink-0" style="color: var(--mut);">
                  {formatRelativeTime(item.done_at ?? item.created_at)}
                </span>
              </div>

              {#if item.niyat}
                <p class="niyat-quote my-1.5">«{item.niyat}»</p>
              {/if}
              {#if item.niyabat_for}
                <div class="flex items-center gap-1 text-[11px] mt-1" style="color: var(--brand);">
                  <Icon name="gift" size={13} />
                  <span>به نیابت از <strong>{item.niyabat_for}</strong></span>
                </div>
              {/if}

              <div class="flex items-center justify-end mt-2">
                <button
                  type="button"
                  class="amin-btn"
                  aria-pressed={item.amined}
                  aria-label={`آمین گفتن برای نیت ${item.user_name}`}
                  disabled={busyId === item.claim_id}
                  onclick={() => amin(item)}
                >
                  <Icon name="hands" size={15} />
                  <span>آمین</span>
                  <span class="amin-count tabular-nums">{formatFaNumber(item.amin_count)}</span>
                </button>
              </div>
            </div>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>
