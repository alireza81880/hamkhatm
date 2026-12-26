export interface EitaaWebApp {
  initData: string;
  version?: string;
  platform?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
      allows_write_to_pm?: boolean;
    };
  };
  colorScheme?: 'dark' | 'light';
  themeParams?: Record<string, string>;
  viewportStableHeight?: number;
  safeAreaInset?: { top?: number; bottom?: number; left?: number; right?: number };
  contentSafeAreaInset?: { top?: number; bottom?: number; left?: number; right?: number };
  ready?: () => void;
  expand?: () => void;
  close?: () => void;
  requestWriteAccess?: (callback?: (allowed: boolean) => void) => void;
  showConfirm?: (message: string, callback?: (ok: boolean) => void) => void;
  showAlert?: (message: string, callback?: () => void) => void;
  openLink?: (url: string) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  MainButton?: {
    setText: (text: string) => void;
    show: () => void;
    hide: () => void;
    enable: () => void;
    disable: () => void;
    setParams: (params: { color?: string; text_color?: string; text?: string }) => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  downloadFile?: (params: { url: string; file_name?: string }) => void;
  share?: (url: string, text?: string) => void;
}

declare global {
  interface Window {
    Eitaa?: { WebApp?: EitaaWebApp };
    Telegram?: { WebApp?: EitaaWebApp };
  }
}

export function getWebApp(): EitaaWebApp | null {
  return window.Eitaa?.WebApp ?? window.Telegram?.WebApp ?? null;
}

/** Distinguishes the standalone browser from an embedded Eitaa/Telegram WebView. */
export function isMessagingWebView(): boolean {
  const wa = getWebApp();
  if (!wa) return false;
  if (wa.initData?.trim()) return true;
  return Boolean(wa.version && wa.version !== '0.0' && wa.platform && wa.platform !== 'unknown');
}

export interface EitaaProfile {
  id: number;
  first_name: string;
  last_name: string;
  username: string;
  photo_url: string;
  allows_write: boolean;
}

/**
 * Reads the profile Eitaa passes in `initDataUnsafe.user`.
 * Returns null when the SDK is absent or didn't share a usable profile.
 */
export function getEitaaProfile(): EitaaProfile | null {
  const u = getWebApp()?.initDataUnsafe?.user;
  if (!u || !Number.isInteger(Number(u.id)) || !String(u.first_name ?? '').trim()) return null;
  return {
    id: Number(u.id),
    first_name: String(u.first_name).trim(),
    last_name: String(u.last_name ?? '').trim(),
    username: String(u.username ?? '').trim(),
    photo_url: String(u.photo_url ?? '').trim(),
    allows_write: Boolean(u.allows_write_to_pm)
  };
}

/** Fills empty profile fields from the SDK without overwriting values from the server. */
export function mergeProfile<T extends EitaaProfile>(server: T, sdk: EitaaProfile | null): T {
  if (!sdk) return server;
  return {
    ...server,
    id: server.id || sdk.id,
    first_name: server.first_name?.trim() || sdk.first_name,
    last_name: server.last_name?.trim() || sdk.last_name,
    username: server.username?.trim() || sdk.username,
    photo_url: server.photo_url?.trim() || sdk.photo_url,
    allows_write: server.allows_write || sdk.allows_write
  };
}

export function initWebApp() {
  const wa = getWebApp();
  if (!wa) return;

  try {
    wa.ready?.();
    wa.expand?.();

    const scheme = wa.colorScheme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', scheme);

    const insetBottom = (wa.contentSafeAreaInset?.bottom ?? wa.safeAreaInset?.bottom ?? 0) + 16;
    const insetTop = wa.contentSafeAreaInset?.top ?? wa.safeAreaInset?.top ?? 0;
    document.documentElement.style.setProperty('--safe-bottom', `${insetBottom}px`);
    document.documentElement.style.setProperty('--safe-top', `${insetTop}px`);
  } catch {
    // Graceful fallback outside WebView
  }
}

export function hapticImpact(style: 'light' | 'medium' = 'light') {
  try {
    getWebApp()?.HapticFeedback?.impactOccurred(style);
  } catch { /* ignore */ }
}

export function hapticNotify(type: 'success' | 'error' | 'warning') {
  try {
    getWebApp()?.HapticFeedback?.notificationOccurred(type);
  } catch { /* ignore */ }
}

export function hapticSelect() {
  try {
    getWebApp()?.HapticFeedback?.selectionChanged();
  } catch { /* ignore */ }
}

export async function confirmNative(message: string): Promise<boolean> {
  const wa = getWebApp();
  if (wa?.showConfirm) {
    return new Promise((resolve) => {
      wa.showConfirm!(message, (ok) => resolve(Boolean(ok)));
    });
  }
  return window.confirm(message);
}

export function requestWriteAccess(): Promise<boolean> {
  const wa = getWebApp();
  if (!wa?.requestWriteAccess) return Promise.resolve(false);
  return new Promise((resolve) => {
    wa.requestWriteAccess!((allowed) => resolve(Boolean(allowed)));
  });
}

export async function shareTextOrUrl(
  title: string,
  text: string,
  url?: string
): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, ...(url ? { url } : {}) });
      return 'shared';
    } catch (error) {
      // A user cancellation is not a failed share and should not unexpectedly copy instead.
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }

  const combined = url ? `${text}\n${url}` : text;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(combined);
      return 'copied';
    }
  } catch {
    // Clipboard API can be denied inside an embedded WebView; try the selection fallback below.
  }

  // execCommand is deprecated but remains the only available clipboard path in some Eitaa WebViews.
  const textarea = document.createElement('textarea');
  textarea.value = combined;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.insetInlineStart = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    textarea.remove();
  }
  return copied ? 'copied' : 'failed';
}
