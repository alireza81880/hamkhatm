<script lang="ts">
  import { onMount } from 'svelte';
  import { api, setApiToken, enableDemoMode } from './lib/api';
  import { DEMO_USER, DEMO_TEMPLATES } from './lib/demo-db';
  import { initWebApp, getWebApp } from './lib/eitaa';
  import { store } from './lib/store.svelte';
  import BottomNav from './components/BottomNav.svelte';
  import ToastHost from './components/ToastHost.svelte';
  import Home from './routes/Home.svelte';
  import Templates from './routes/Templates.svelte';
  import Create from './routes/Create.svelte';
  import KhatmDetail from './routes/KhatmDetail.svelte';
  import Me from './routes/Me.svelte';
  import Done from './routes/Done.svelte';
  import Settings from './routes/Settings.svelte';
  import HeroCardPicker from './prototypes/HeroCardPicker.svelte';
  import Icon from './components/Icon.svelte';

  const isProto = $state(
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('proto') === '1'
  );

  onMount(() => {
    if (isProto) return;

    initWebApp();

    const wa = getWebApp();
    const onBack = () => store.back();
    wa?.BackButton?.onClick(onBack);

    const startLocalMode = () => {
      enableDemoMode();
      store.user = DEMO_USER;
      store.templates = DEMO_TEMPLATES;
      store.authState = 'ready';

      const kParam = new URLSearchParams(window.location.search).get('k');
      if (kParam) {
        store.navigate({ name: 'khatm', id: kParam }, true);
      }
    };

    (async () => {
      const initData = wa?.initData ?? '';
      if (!initData) {
        // Standalone browser / preview: open immediately with full local interactive state
        startLocalMode();
        return;
      }

      try {
        const sess = await api.authEitaa(initData);
        setApiToken(sess.token);
        store.user = sess.user;
        store.authState = 'ready';

        api.getTemplates().then((t) => (store.templates = t)).catch(() => {});

        if (sess.start_param) {
          store.navigate({ name: 'khatm', id: sess.start_param }, true);
        }
      } catch {
        // If remote HMAC endpoint isn't configured in preview, fall back smoothly to local mode
        startLocalMode();
      }
    })();

    return () => {
      wa?.BackButton?.offClick(onBack);
    };
  });

  const showBottomNav = $derived(
    !isProto &&
      store.authState === 'ready' &&
      (store.route.name === 'home' || store.route.name === 'templates' || store.route.name === 'me')
  );
</script>

{#if isProto}
  <HeroCardPicker />
{:else}
  <main class="max-w-xl mx-auto px-4 min-h-dvh {showBottomNav ? 'safe-bottom-pad' : 'pb-8'}" style="padding-top: var(--safe-top);">
    {#if store.authState === 'loading'}
      <div class="pt-20 flex flex-col items-center justify-center gap-4 text-center anim-enter">
        <div class="w-16 h-16 rounded-full flex items-center justify-center fox-glow" style="background: var(--ember); color: #0D1117;">
          <Icon name="sparkles" size={28} />
        </div>
        <div class="text-sm font-bold">در حال آماده‌سازی هم‌ختم...</div>
        <div class="skeleton h-3 w-40"></div>
      </div>
    {:else}
      {#if store.route.name === 'home'}
        <Home />
      {:else if store.route.name === 'templates'}
        <Templates />
      {:else if store.route.name === 'create'}
        <Create templateId={store.route.templateId} />
      {:else if store.route.name === 'khatm'}
        <KhatmDetail id={store.route.id} />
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
      {/if}
    {/if}
  </main>

  {#if showBottomNav}
    <BottomNav />
  {/if}
  <ToastHost />
{/if}
