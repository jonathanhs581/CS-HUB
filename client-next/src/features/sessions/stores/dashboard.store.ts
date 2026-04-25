import { create } from 'zustand'

import type { TicketStatus } from '../types'
import type { ContactTagFilter } from '../utils'

type DashboardState = {
  contactSearch: string
  contactTagFilter: ContactTagFilter
  qrCode: string | null
  qrDialogOpen: boolean
  qrSessionId: string | null
  qrStatus: 'idle' | 'scanning' | 'connected'
  selectedContactKey: string | null
  selectedSessionId: string | null
  ticketStatusFilter: TicketStatus
  closeQrDialog: () => void
  openQrDialog: (sessionId?: string | null) => void
  setContactSearch: (value: string) => void
  setContactTagFilter: (value: ContactTagFilter) => void
  setQrCode: (value: string | null) => void
  setQrStatus: (value: 'idle' | 'scanning' | 'connected') => void
  setSelectedContactKey: (value: string | null) => void
  setSelectedSessionId: (value: string | null) => void
  setTicketStatusFilter: (value: TicketStatus) => void
}

export const useDashboardStore = create<DashboardState>((set) => ({
  contactSearch: '',
  contactTagFilter: 'all',
  qrCode: null,
  qrDialogOpen: false,
  qrSessionId: null,
  qrStatus: 'idle',
  selectedContactKey: null,
  selectedSessionId: null,
  ticketStatusFilter: 'open',
  closeQrDialog: () =>
    set({
      qrCode: null,
      qrDialogOpen: false,
      qrSessionId: null,
      qrStatus: 'idle',
    }),
  openQrDialog: (qrSessionId = null) =>
    set({
      qrCode: null,
      qrDialogOpen: true,
      qrSessionId,
      qrStatus: qrSessionId ? 'scanning' : 'idle',
    }),
  setContactSearch: (contactSearch) => set({ contactSearch }),
  setContactTagFilter: (contactTagFilter) => set({ contactTagFilter }),
  setQrCode: (qrCode) => set({ qrCode, qrStatus: qrCode ? 'scanning' : 'idle' }),
  setQrStatus: (qrStatus) => set({ qrStatus }),
  setSelectedContactKey: (selectedContactKey) => set({ selectedContactKey }),
  setSelectedSessionId: (selectedSessionId) =>
    set({ selectedContactKey: null, selectedSessionId }),
  setTicketStatusFilter: (ticketStatusFilter) =>
    set({ selectedContactKey: null, ticketStatusFilter }),
}))
