// app/src/store/authStore.ts
// Fix : initialise langStore avec les préférences user au démarrage

import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { authApi, saveTokens, clearTokens, authSignal } from '../services/api';
import { userApi } from '../services/api';
import { useLangStore } from './langStore';
import type { PreferredLanguage } from '../types/preferences';

function supportedLocale(): PreferredLanguage {
  const code = useLangStore.getState().locale.slice(0, 2);
  return (['fr', 'en', 'de', 'es', 'it'].includes(code) ? code : 'en') as PreferredLanguage;
}

interface User {
  id: string;
  email: string;
  username: string;
  avatarColor: string;
  createdAt: string;
  preferredLanguage?: string;
  preferredCurrency?: string;
  pushToken?: string;
  notifExpense?: boolean;
  notifReminder?: boolean;
}

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  initialize: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
}

// Langue et devise enregistrees sur le compte.
function applyPreferences(user: User) {
  if (user.preferredLanguage) useLangStore.getState().setLocale(user.preferredLanguage);
  if (user.preferredCurrency) useLangStore.getState().setCurrency(user.preferredCurrency);
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,

  initialize: async () => {
    try {
      const token = await SecureStore.getItemAsync('splitit_access_token');
      if (token) {
        const user = await userApi.getMe();
        // Restaurer langue et devise depuis les préférences sauvegardées
        applyPreferences(user);
        set({ user, isAuthenticated: true });
      }
    } catch {
      await clearTokens();
    } finally {
      set({ isLoading: false });
    }
  },

  login: async (email, password) => {
    const data = await authApi.login(email, password);
    await saveTokens(data.accessToken, data.refreshToken);
    applyPreferences(data.user);
    set({ user: data.user, isAuthenticated: true });
  },

  register: async (email, username, password) => {
    const data = await authApi.register(email, username, password);
    await saveTokens(data.accessToken, data.refreshToken);
    // Le serveur cree le compte en francais : sans ceci, l'application
    // repasserait en francais au deuxieme lancement.
    const locale = supportedLocale();
    userApi.updatePreferences({ preferredLanguage: locale }).catch(() => {});
    data.user.preferredLanguage = locale;
    set({ user: data.user, isAuthenticated: true });
  },

  logout: async () => {
    const refresh = await SecureStore.getItemAsync('splitit_refresh_token');
    if (refresh) {
      try { await authApi.logout(refresh); } catch {}
    }
    await clearTokens();
    set({ user: null, isAuthenticated: false });
  },

  setUser: (user) => set({ user }),
}));

authSignal.onLogout(() => useAuthStore.getState().logout());
