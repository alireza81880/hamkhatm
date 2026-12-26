<script lang="ts">
  import { onMount } from 'svelte';
  import { api, setApiToken, enableDemoMode } from './lib/api';
  import { DEMO_USER, DEMO_TEMPLATES } from './lib/demo-db';
  import { initWebApp, getWebApp, getEitaaProfile, isMessagingWebView, mergeProfile } from './lib/eitaa';
  import { store } from './lib/store.svelte';
  import BottomNav from './components/BottomNav.svelte';
  import ToastHost from './components/ToastHost.svelte';
  import Home from './routes/Home.svelte';
  import Explore from './routes/Explore.svelte';
  import Templates from './routes/Templates.svelte';
  import Create from './routes/Create.svelte';
  import KhatmDetail from './routes/KhatmDetail.svelte';
  import Me from './routes/Me.svelte';
  import Done from './routes/Done.svelte';
  import Settings from './routes/Settings.svelte';
  import Recurring from './routes/Recurring.svelte';
  import Memorials from './routes/Memorials.svelte';
  import Recap from './routes/Recap.svelte';
  import Tasbih from './routes/Tasbih.svelte';
  import HeroCardPicker from './prototypes/HeroCardPicker.svelte';
  import BrandMark from './components/BrandMark.svelte';

  const isProto = $state(
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('proto') === '1'
  );

  onMount(() => {
    if (isProto) {
      store.initTheme();
      return;
    }

    // Read Eitaa's color scheme first; initTheme then gives the saved user choice priority.
    initWebApp();
    store.initTheme();

    const wa = getWebApp();
    const onBack = () => store.back();
    wa?.BackButton?.onClick(onBack);

    const startLocalMode = () => {
      const sdkProfile = getEitaaProfile();
      store.authError = '';
      if (isMessagingWebView()) {
        store.authError = 'ورود از ایتا تأیید نشد. اتصال را بررسی کنید و برنامه را دوباره از ایتا باز کنید.';
        store.authState = 'error';
        return;
      }
      enableDemoMode();
      if (sdkProfile) {
        store.user = { ...DEMO_USER, ...sdkProfile };
        store.profileSource = 'eitaa';
      } else {
        store.user = DEMO_USER;
        store.profileSource = 'fallback';
      }
      store.templates = DEMO_TEMPLATES;
      store.authState = 'ready';

      const params = new URLSearchParams(window.location.search);
      const startParam = params.get('startapp');
      const kParam = params.get('k');
      if (startParam) {
        store.openStartParam(startParam);
      } else if (kParam) {
        store.navigate({ name: 'khatm', id: kParam }, true);
      }
    };

    (async () => {
      const initData = wa?.initData ?? '';
      if (!initData) {
        startLocalMode();
        return;
      }

      try {
        const sdkProfile = getEitaaProfile();
        const sess = await api.authEitaa(initData);
        setApiToken(sess.token);
        store.authError = '';
        store.user = mergeProfile(sess.user, sdkProfile);
        store.profileSource = 'eitaa';
        store.authState = 'ready';

        // If Eitaa's signed profile had no photo, ask the server once for the stored profile.
        if (!store.user.photo_url) {
          api
            .getMe()
            .then((me) => {
              if (store.user) store.user = mergeProfile({ ...store.user, ...me }, sdkProfile);
            })
            .catch(() => {});
        }

        api.getTemplates().then((t) => (store.templates = t)).catch(() => {});

        if (sess.start_param) {
          store.openStartParam(sess.start_param);
        }
      } catch {
        // Never silently switch an Eitaa session to local demo data: that makes a new public khatm
        // appear successful to its owner while it never reaches the shared D1 database.
        store.authError = 'ورود از ایتا کامل نشد. اتصال را بررسی کنید و برنامه را دوباره باز کنید.';
        store.authState = 'error';
      }
    })();

    return () => {
      wa?.BackButton?.offClick(onBack);
    };
  });

  const showBottomNav = $derived(
    !isProto &&
      store.authState === 'ready' &&
      ['home', 'explore', 'templates', 'me'].includes(store.route.name)
  );
</script>

<div class="aurora-bg" aria-hidden="true">
  <span class="aurora-blob aurora-b1"></span>
  <span class="aurora-blob aurora-b2"></span>
  <span class="aurora-dots"></span>
</div>

{#if isProto}
  <HeroCardPicker />
{:else}
  <main class="max-w-xl mx-auto px-4 min-h-dvh {showBottomNav ? 'safe-bottom-pad' : 'pb-10'}" style="padding-top: max(var(--safe-top), env(safe-area-inset-top, 0px));">
    {#if store.authState === 'loading'}
      <div class="pt-20 flex flex-col items-center justify-center gap-4 text-center anim-enter">
        <BrandMark size={64} class="fox-glow rounded-[20px]" />
        <div class="text-sm font-bold">در حال آماده‌سازی هم‌نوا…</div>
        <div class="skeleton h-3 w-40"></div>
      </div>
    {:else if store.authState === 'error'}
      <section class="card-surface mt-16 p-6 text-center space-y-3" role="alert">
        <BrandMark size={52} class="mx-auto" />
        <h1 class="page-title">ورود از ایتا انجام نشد</h1>
        <p class="text-sm m-0" style="color: var(--mut);">{store.authError}</p>
        <button type="button" class="ember-btn w-full" onclick={() => window.location.reload()}>
          تلاش دوباره
        </button>
      </section>
    {:else}
      {#if store.profileSource === 'fallback'}
        <aside class="demo-mode-banner" role="status">
          پیش‌نمایش محلی است؛ اطلاعات فقط روی همین دستگاه ذخیره می‌شوند و با دیگران همگام نیستند.
          برای ساخت ختم مشترک، برنامه را از ایتا باز کنید.
        </aside>
      {/if}
      {#if store.route.name === 'home'}
        <Home />
      {:else if store.route.name === 'explore'}
        <Explore />
      {:else if store.route.name === 'templates'}
        <Templates />
      {:else if store.route.name === 'create'}
        <Create templateId={store.route.templateId} title={store.route.title} niyat={store.route.niyat} />
      {:else if store.route.name === 'khatm'}
        <KhatmDetail id={store.route.id} chainNext={store.route.chainNext} />
      {:else if store.route.name === 'me'}
        <Me />
      {:else if store.route.name === 'done'}
        <Done
          id={store.route.id}
          title={store.route.title}
          shareUrl={store.route.shareUrl}
          participants={store.route.participants}
          doneCount={store.route.doneCount}
          unit={store.route.unit}
        />
      {:else if store.route.name === 'settings'}
        <Settings />
      {:else if store.route.name === 'recurring'}
        <Recurring />
      {:else if store.route.name === 'memorials'}
        <Memorials />
      {:else if store.route.name === 'recap'}
        <Recap />
      {:else if store.route.name === 'tasbih'}
        <Tasbih khatmId={store.route.khatmId} />
      {/if}
    {/if}
  </main>

  {#if showBottomNav}
    <BottomNav />
  {/if}
  <ToastHost raised={showBottomNav} />
{/if}
