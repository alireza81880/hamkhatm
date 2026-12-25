import type { User, Template } from './api';
import { getWebApp, hapticSelect } from './eitaa';

export type Route =
  | { name: 'home' }
  | { name: 'explore' }
  | { name: 'templates' }
  | { name: 'create'; templateId: string }
  | { name: 'khatm'; id: string }
  | { name: 'done'; id: string; title: string; shareUrl: string; participants: number; doneCount: number; unit: string }
  | { name: 'me' }
  | { name: 'settings' };

export interface ToastItem {
  id: number;
  message: string;
  kind: 'info' | 'ok' | 'err';
}

const THEME_KEY = 'hamkhatm_theme';

class AppStore {
  user = $state<User | null>(null);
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
    this.applyTheme('light');
  }

  toggleTheme() {
    hapticSelect();
    this.applyTheme(this.theme === 'light' ? 'dark' : 'light');
  }

  applyTheme(mode: 'light' | 'dark') {
    this.theme = mode;
    document.documentElement.setAttribute('data-theme', mode);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#070d0b' : '#eef4f0');
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch { /* ignore */ }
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
