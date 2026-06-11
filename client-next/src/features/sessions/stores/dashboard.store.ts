import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'

import type { TicketStatus } from '../types'
import type { ContactTagFilter } from '../utils'

type QrStatus = 'idle' | 'scanning' | 'connected' | 'expired' | 'error'

type DashboardState = {
  contactSearch: string
  contactTagFilter: ContactTagFilter
  qrCode: string | null
  qrDialogOpen: boolean
  qrError: string | null
  qrExpiresAt: number | null
  qrSessionId: string | null
  qrStatus: QrStatus
  selectedContactKey: string | null
  selectedSessionId: string | null
  ticketStatusFilter: TicketStatus
  closeQrDialog: () => void
  openQrDialog: (sessionId?: string | null) => void
  setContactSearch: (value: string) => void
  setContactTagFilter: (value: ContactTagFilter) => void
  setQrCode: (value: string | null) => void
  setQrError: (error: string) => void
  setQrExpired: () => void
  setQrStatus: (value: QrStatus) => void
  setSelectedContactKey: (value: string | null) => void
  setSelectedSessionId: (value: string | null) => void
  setTicketStatusFilter: (value: TicketStatus) => void
}

export const useDashboardStore = create<DashboardState>()(
  immer((set) => ({
    contactSearch: '',
    contactTagFilter: 'all',
    qrCode: null,
    qrDialogOpen: false,
    qrError: null,
    qrExpiresAt: null,
    qrSessionId: null,
    qrStatus: 'idle',
    selectedContactKey: null,
    selectedSessionId: null,
    ticketStatusFilter: 'open',
    closeQrDialog: () =>
      set((state) => {
        state.qrCode = null
        state.qrDialogOpen = false
        state.qrError = null
        state.qrExpiresAt = null
        state.qrSessionId = null
        state.qrStatus = 'idle'
      }),
    openQrDialog: (qrSessionId = null) =>
      set((state) => {
        state.qrCode = null
        state.qrDialogOpen = true
        state.qrError = null
        state.qrExpiresAt = null
        state.qrSessionId = qrSessionId
        state.qrStatus = qrSessionId ? 'scanning' : 'idle'
      }),
    setContactSearch: (contactSearch) =>
      set((state) => {
        state.contactSearch = contactSearch
      }),
    setContactTagFilter: (contactTagFilter) =>
      set((state) => {
        state.contactTagFilter = contactTagFilter
      }),
    setQrCode: (qrCode) =>
      set((state) => {
        state.qrCode = qrCode
        state.qrExpiresAt = qrCode ? Date.now() + 60_000 : null
        state.qrStatus = qrCode ? 'scanning' : 'idle'
      }),
    setQrError: (error) =>
      set((state) => {
        state.qrCode = null
        state.qrError = error
        state.qrExpiresAt = null
        state.qrStatus = 'error'
      }),
    setQrExpired: () =>
      set((state) => {
        state.qrCode = null
        state.qrExpiresAt = null
        state.qrStatus = 'expired'
      }),
    setQrStatus: (qrStatus) =>
      set((state) => {
        state.qrStatus = qrStatus
      }),
    setSelectedContactKey: (selectedContactKey) =>
      set((state) => {
        state.selectedContactKey = selectedContactKey
      }),
    setSelectedSessionId: (selectedSessionId) =>
      set((state) => {
        state.selectedContactKey = null
        state.selectedSessionId = selectedSessionId
      }),
    setTicketStatusFilter: (ticketStatusFilter) =>
      set((state) => {
        state.selectedContactKey = null
        state.ticketStatusFilter = ticketStatusFilter
      }),
  }))
)
