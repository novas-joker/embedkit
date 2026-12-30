import { create } from 'zustand';
import { apiRequest, clearTokens, getAccessToken, setTokens } from '../lib/api';
import type { AuthUser, EnvironmentName, ProjectItem } from '../types';

interface AppState {
  user: AuthUser | null;
  authChecked: boolean;
  projects: ProjectItem[];
  selectedProjectId: string | null;
  environment: EnvironmentName;
  globalSearch: string;
  toast: { message: string; tone: 'default' | 'success' | 'danger' } | null;

  checkAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    organization_name: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  loadProjects: () => Promise<void>;
  setSelectedProjectId: (id: string) => void;
  setEnvironment: (env: EnvironmentName) => void;
  setGlobalSearch: (q: string) => void;
  notify: (message: string, tone?: 'default' | 'success' | 'danger') => void;
  clearToast: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  user: null,
  authChecked: false,
  projects: [],
  selectedProjectId: null,
  environment: 'sandbox',
  globalSearch: '',
  toast: null,

  checkAuth: async () => {
    const token = getAccessToken();
    if (!token) {
      set({ user: null, authChecked: true });
      return;
    }
    try {
      const user = await apiRequest<AuthUser>('/auth/me');
      set({ user, authChecked: true });
      await get().loadProjects();
    } catch {
      clearTokens();
      set({ user: null, authChecked: true });
    }
  },

  login: async (email, password) => {
    const res = await apiRequest<{ access_token: string; refresh_token: string; user: AuthUser }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
    );
    setTokens(res.access_token, res.refresh_token);
    set({ user: res.user, authChecked: true });
    await get().loadProjects();
  },

  register: async (payload) => {
    const res = await apiRequest<{ access_token: string; refresh_token: string; user: AuthUser }>(
      '/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    setTokens(res.access_token, res.refresh_token);
    set({ user: res.user, authChecked: true });
    await get().loadProjects();
  },

  logout: async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network error on logout
    }
    clearTokens();
    set({ user: null, projects: [], selectedProjectId: null });
  },

  loadProjects: async () => {
    try {
      const res = await apiRequest<{ items: ProjectItem[] }>('/projects');
      const current = get().selectedProjectId;
      const validCurrent = res.items.find((p) => p.id === current)?.id;
      set({
        projects: res.items,
        selectedProjectId: validCurrent || res.items[0]?.id || null,
      });
    } catch {
      // Keep current list on transient failure
    }
  },

  setSelectedProjectId: (id) => set({ selectedProjectId: id }),
  setEnvironment: (environment) => set({ environment }),
  setGlobalSearch: (globalSearch) => set({ globalSearch }),
  notify: (message, tone = 'default') => {
    set({ toast: { message, tone } });
    window.setTimeout(() => {
      if (get().toast?.message === message) set({ toast: null });
    }, 3200);
  },
  clearToast: () => set({ toast: null }),
}));
