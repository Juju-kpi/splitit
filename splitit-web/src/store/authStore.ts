// src/store/authStore.ts
import { create } from 'zustand'
import { authApi, userApi, saveTokens, clearTokens, getAccessToken, authSignal } from '@/lib/api'
import { User } from '@/types'
import { useLangStore } from './langStore'

// Langue et devise enregistrees sur le compte, comme sur mobile.
function applyPreferences(user: any) {
  if (user?.preferredLanguage) useLangStore.getState().setLocale(user.preferredLanguage)
  if (user?.preferredCurrency) useLangStore.getState().setCurrency(user.preferredCurrency)
}

interface AuthState {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  initialize: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  register: (email: string, username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  setUser: (user: User) => void
}

export const useAuthStore = create<AuthState>(set => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,

  initialize: async () => {
    try {
      const token = getAccessToken()
      if (token) {
        const user = await userApi.getMe()
        applyPreferences(user)
        set({ user, isAuthenticated: true })
      }
    } catch {
      clearTokens()
    } finally {
      set({ isLoading: false })
    }
  },

  login: async (email, password) => {
    const data = await authApi.login(email, password)
    saveTokens(data.accessToken, data.refreshToken)
    applyPreferences(data.user)
    set({ user: data.user, isAuthenticated: true })
  },

  register: async (email, username, password) => {
    const data = await authApi.register(email, username, password)
    saveTokens(data.accessToken, data.refreshToken)
    // Le serveur cree le compte en francais : on y enregistre la langue choisie.
    const locale = useLangStore.getState().locale
    userApi.updatePreferences({ preferredLanguage: locale }).catch(() => {})
    data.user.preferredLanguage = locale
    set({ user: data.user, isAuthenticated: true })
  },

  logout: async () => {
    const refresh = typeof window !== 'undefined' ? localStorage.getItem('splitit_refresh') : null
    if (refresh) {
      try { await authApi.logout(refresh) } catch {}
    }
    clearTokens()
    set({ user: null, isAuthenticated: false })
  },

  setUser: user => set({ user }),
}))

authSignal.onLogout(() => useAuthStore.getState().logout())
