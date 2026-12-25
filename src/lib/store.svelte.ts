import type { User, Template } from './api';
import { getWebApp, hapticSelect } from './eitaa';

export type Route =
  | { name: 'home' }
  | { name: 'explore' }
  | { name: 'templates' }
  | { name: 'create'; templateId: string; title?: string; niyat?: string }
  | { name: 'khatm'; id: string; chainNext?: number }
  | { name: 'done'; id: string; title: string; shareUrl: string; participants: number; doneCount: number; unit: string }
  | { name: 'me' }
  | { name: 'settings' }
  | { name: 'recurring' }
  | { name: 'memorials' }
  | { name: 'recap' }
  | { name: 'tasbih'; khatmId?: string };

export interface ToastItem {
  id: number;
  message: string;
  kind: 'info' | 'ok' | 'err';
}

const THEME_KEY = 'hamkhatm_theme';

class AppStore {
  user = $state<User | null>(null);
  /** Where the signed-in profile came from: Eitaa initData, or the local fallback. */
  profileSource = $state<'eitaa' | 'fallback'>('fallback');
  authState = $state<'loading' | 'ready'>('loading');
  templates = $state<Template[]>([]);
  routeStack = $state<Route[]>([{ name: 'home' }]);
  toasts = $state<ToastItem[]>([]);
  theme = $state<'light' | 'dark'>('light');
  private nextToastId = 1;

  get route(): Route {
    return this.routeStack[this.routeStack.length - 1] ?? { name: 'home' };
  }

  get canGoBack(): boolean {
    return this.routeStack.length > 1 || this.route.name !== 'home';
  }

  initTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') {
        this.applyTheme(saved);
        return;
      }
    } catch { /* ignore */ }
    // No saved preference yet: keep the scheme Eitaa's SDK reported (initWebApp), else light.
    const current = document.documentElement.getAttribute('data-theme');
    this.applyTheme(current === 'dark' ? 'dark' : 'light');
  }

  toggleTheme() {
    hapticSelect();
    this.applyTheme(this.theme === 'light' ? 'dark' : 'light');
  }

  applyTheme(mode: 'light' | 'dark') {
    this.theme = mode;
    document.documentElement.setAttribute('data-theme', mode);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#070d0b' : '#fbf7f2');
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch { /* ignore */ }
  }

  /** Opens `startapp` deep links: `k_<id>` or `chain_<khatmId>_<partIdx>`. */
  openStartParam(param: string | null | undefined): boolean {
    if (!param) return false;
    if (/^k_[a-z0-9]{10}$/.test(param)) {
      this.navigate({ name: 'khatm', id: param }, true);
      return true;
    }
    const chain = /^chain_(k_[a-z0-9]{10})(?:_(\d+))?$/.exec(param);
    if (chain) {
      this.navigate({ name: 'khatm', id: chain[1], chainNext: chain[2] ? Number(chain[2]) : undefined }, true);
      return true;
    }
    return false;
  }

  navigate(route: Route, replace = false) {
    hapticSelect();
    if (replace) {
      // Keep home underneath so Back ALWAYS works cleanly instead of stranding the user
      if (route.name === 'home') {
        this.routeStack = [{ name: 'home' }];
      } else {
        this.routeStack = [{ name: 'home' }, route];
      }
    } else {
      this.routeStack = [...this.routeStack, route];
    }
    this.syncBackButton();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  goTab(name: 'home' | 'explore' | 'templates' | 'me') {
    hapticSelect();
    this.routeStack = [{ name }];
    this.syncBackButton();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  back() {
    hapticSelect();
    if (this.routeStack.length > 1) {
      this.routeStack = this.routeStack.slice(0, -1);
    } else {
      // Never dead-end on inner pages
      this.routeStack = [{ name: 'home' }];
    }
    this.syncBackButton();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  syncBackButton() {
    const bb = getWebApp()?.BackButton;
    if (!bb) return;
    if (this.route.name !== 'home' && (this.routeStack.length > 1 || !['explore', 'templates', 'me'].includes(this.route.name))) {
      bb.show();
    } else {
      bb.hide();
    }
  }

  toast(message: string, kind: 'info' | 'ok' | 'err' = 'info') {
    const id = this.nextToastId++;
    this.toasts = [...this.toasts, { id, message, kind }];
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    }, 2600);
  }
}

export const store = new AppStore();
