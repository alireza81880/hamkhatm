import type { User, Template } from './api';
import { getWebApp, hapticSelect } from './eitaa';

export type Route =
  | { name: 'home' }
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

class AppStore {
  user = $state<User | null>(null);
  authState = $state<'loading' | 'ready' | 'unauth'>('loading');
  authError = $state<string>('');
  templates = $state<Template[]>([]);
  routeStack = $state<Route[]>([{ name: 'home' }]);
  toasts = $state<ToastItem[]>([]);
  private nextToastId = 1;

  get route(): Route {
    return this.routeStack[this.routeStack.length - 1] ?? { name: 'home' };
  }

  get canGoBack(): boolean {
    return this.routeStack.length > 1;
  }

  navigate(route: Route, replace = false) {
    hapticSelect();
    if (replace) {
      this.routeStack = [route];
    } else {
      this.routeStack = [...this.routeStack, route];
    }
    this.syncBackButton();
  }

  goTab(name: 'home' | 'templates' | 'me') {
    hapticSelect();
    this.routeStack = [{ name }];
    this.syncBackButton();
  }

  back() {
    if (this.routeStack.length > 1) {
      hapticSelect();
      this.routeStack = this.routeStack.slice(0, -1);
      this.syncBackButton();
    }
  }

  syncBackButton() {
    const bb = getWebApp()?.BackButton;
    if (!bb) return;
    if (this.routeStack.length > 1) {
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
