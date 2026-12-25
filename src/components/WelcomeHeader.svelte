<script lang="ts">
  import { store } from '../lib/store.svelte';

  // Two states:
  // 1) Eitaa gave us the person's profile → greeting + name + avatar (photo or initial) with an online dot.
  // 2) No profile (browser preview, failed auth, missing user) → the original short pill text.
  const hasProfile = $derived(
    store.profileSource === 'eitaa' && Boolean(store.user?.first_name && store.user.first_name.trim())
  );
  const fullName = $derived(
    [store.user?.first_name, store.user?.last_name].filter((part) => part && part.trim()).join(' ').trim()
  );
  const initial = $derived((store.user?.first_name ?? 'هم').trim().slice(0, 1) || 'هم');

  let photoFailed = $state(false);
  const photoUrl = $derived(store.user?.photo_url?.trim() ?? '');
  const showPhoto = $derived(Boolean(photoUrl) && !photoFailed);

  $effect(() => {
    // A new profile photo should be tried again even if a previous URL failed.
    photoUrl;
    photoFailed = false;
  });
</script>

{#if hasProfile}
  <div class="welcome-profile">
    <div class="welcome-avatar" aria-hidden="true">
      {#if showPhoto}
        <img class="welcome-avatar__media" src={photoUrl} alt="" onerror={() => (photoFailed = true)} />
      {:else}
        <span class="welcome-avatar__media">{initial}</span>
      {/if}
      <span class="welcome-online"></span>
    </div>
    <div class="welcome-copy">
      <span class="welcome-hi">سلام، خوش آمدی</span>
      <strong class="welcome-name">{fullName}</strong>
    </div>
  </div>
{:else}
  <span class="pill pill-fox mb-3">سلام {store.user?.first_name ?? 'دوست گرامی'}</span>
{/if}
