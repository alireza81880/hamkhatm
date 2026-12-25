export interface EitaaWebApp {
  initData: string;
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

export async function shareTextOrUrl(title: string, text: string, url?: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return 'shared';
    }
  } catch {
    // User cancelled or unsupported; fallback to clipboard
  }
  const combined = url ? `${text}\n${url}` : text;
  try {
    await navigator.clipboard.writeText(combined);
    return 'copied';
  } catch {
    return 'failed';
  }
}
