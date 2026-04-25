import { create } from 'zustand'

import type { TicketStatus } from '../types'
import type { ContactTagFilter } from '../utils'

type DashboardState = {
  contactSearch: string
  contactTagFilter: ContactTagFilter
  selectedContactKey: string | null
  selectedSessionId: string | null
  ticketStatusFilter: TicketStatus
  setContactSearch: (value: string) => void
  setContactTagFilter: (value: ContactTagFilter) => void
  setSelectedContactKey: (value: string | null) => void
  setSelectedSessionId: (value: string | null) => void
  setTicketStatusFilter: (value: TicketStatus) => void
}

export const useDashboardStore = create<DashboardState>((set) => ({
  contactSearch: '',
  contactTagFilter: 'all',
  selectedContactKey: null,
  selectedSessionId: null,
  ticketStatusFilter: 'open',
  setContactSearch: (contactSearch) => set({ contactSearch }),
  setContactTagFilter: (contactTagFilter) => set({ contactTagFilter }),
  setSelectedContactKey: (selectedContactKey) => set({ selectedContactKey }),
  setSelectedSessionId: (selectedSessionId) =>
    set({ selectedContactKey: null, selectedSessionId }),
  setTicketStatusFilter: (ticketStatusFilter) =>
    set({ selectedContactKey: null, ticketStatusFilter }),
}))
