import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'

type MessageComposerState = {
  cannedOpenByKey: Record<string, boolean>
  cannedQueryByKey: Record<string, string>
  drafts: Record<string, string>
  setCannedOpen: (key: string, value: boolean) => void
  setCannedQuery: (key: string, value: string) => void
  clearDraft: (key: string) => void
  setDraft: (key: string, value: string) => void
}

export const useMessageComposerStore = create<MessageComposerState>()(
  immer((set) => ({
    cannedOpenByKey: {},
    cannedQueryByKey: {},
    drafts: {},
    clearDraft: (key) =>
      set((state) => {
        delete state.drafts[key]
      }),
    setCannedOpen: (key, value) =>
      set((state) => {
        state.cannedOpenByKey[key] = value
      }),
    setCannedQuery: (key, value) =>
      set((state) => {
        state.cannedQueryByKey[key] = value
      }),
    setDraft: (key, value) =>
      set((state) => {
        state.drafts[key] = value
      }),
  })),
)
