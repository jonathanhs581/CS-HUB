import { create } from 'zustand'

type PreferencesState = {
  notificationsEnabled: boolean
  setNotificationsEnabled: (value: boolean) => void
  toggleNotifications: () => void
}

const notificationStorageKey = 'notif_enabled'

function getInitialNotificationsEnabled() {
  if (typeof window === 'undefined') return true

  return window.localStorage.getItem(notificationStorageKey) !== 'false'
}

function persistNotificationsEnabled(value: boolean) {
  if (typeof window === 'undefined') return

  window.localStorage.setItem(notificationStorageKey, String(value))
}

export const usePreferencesStore = create<PreferencesState>((set) => ({
  notificationsEnabled: getInitialNotificationsEnabled(),
  setNotificationsEnabled: (notificationsEnabled) => {
    persistNotificationsEnabled(notificationsEnabled)
    set({ notificationsEnabled })
  },
  toggleNotifications: () =>
    set((state) => {
      const notificationsEnabled = !state.notificationsEnabled
      persistNotificationsEnabled(notificationsEnabled)

      return { notificationsEnabled }
    }),
}))
