<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { isUsingDemoMode } from '../lib/api';
  import { demoDb } from '../lib/demo-db';
  import { requestWriteAccess } from '../lib/eitaa';
  import Icon from '../components/Icon.svelte';

  let asking = $state(false);
  const demo = isUsingDemoMode();

  function resetDemo() {
    demoDb.reset();
    store.toast('داده‌های محلی پاک شدند', 'ok');
    store.goTab('home');
  }

  async function askWrite() {
    asking = true;
    try {
      const ok = await requestWriteAccess();
      if (ok) {
        if (store.user) store.user = { ...store.user, allows_write: true };
        store.toast('اجازهٔ ارسال پیام فعال شد', 'ok');
      } else {
        store.toast('اجازهٔ ارسال پیام داده نشد؛ بعداً دوباره تلاش کنید.', 'info');
      }
    } finally {
      asking = false;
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
    <h1 class="page-title">تنظیمات</h1>
  </header>

  <section class="card-surface p-4 space-y-3">
    <div class="flex items-center justify-between">
      <div>
        <div class="text-sm font-bold">دریافت پیام یادآوری</div>
        <div class="text-xs mt-0.5" style="color: var(--mut);">
          برای دریافت یادآوری‌های اختیاری و پیام پایان ختم
        </div>
      </div>
      <span class="pill {store.user?.allows_write ? 'pill-ok' : 'pill-mut'}">
        {store.user?.allows_write ? 'فعال' : 'غیرفعال'}
      </span>
    </div>
    {#if !store.user?.allows_write}
      <button type="button" class="ember-btn w-full" disabled={asking} onclick={askWrite}>
        فعال‌سازی دسترسی پیام
      </button>
    {/if}
  </section>

  <section class="card-surface p-4 space-y-2 text-xs" style="color: var(--mut);">
    <div class="font-bold text-sm" style="color: var(--txt);">درباره هم‌نوا</div>
    <p class="m-0 leading-relaxed">
      هم‌نوا بستر هماهنگی اهداف جمعی معنوی است؛ بدون تبلیغات، بدون ردیاب شخص ثالث و بدون هیچ‌گونه پرداخت مالی.
    </p>
    <p class="m-0 tabular-nums">نسخه ۱.۰.۰</p>
  </section>

  {#if demo}
    <section class="card-surface p-4 space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <div class="text-sm font-bold">حالت پیش‌نمایش محلی</div>
          <div class="text-xs mt-0.5" style="color: var(--mut);">
            تغییرات شما در مرورگر ذخیره می‌شوند و به سرور نیاز نیست.
          </div>
        </div>
        <span class="pill pill-fox">محلی</span>
      </div>
      <div class="flex gap-2">
        <button type="button" class="ghost-btn flex-1 text-xs" onclick={resetDemo}>
          پاک کردن داده‌ها
        </button>
        <a href="/?proto=1" class="ghost-btn flex-1 text-xs no-underline">
          مقایسه طرح‌ها
        </a>
      </div>
    </section>
  {/if}
</div>
