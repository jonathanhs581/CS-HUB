import { create } from 'zustand'

type MessageComposerState = {
  cannedOpenByKey: Record<string, boolean>
  cannedQueryByKey: Record<string, string>
  drafts: Record<string, string>
  setCannedOpen: (key: string, value: boolean) => void
  setCannedQuery: (key: string, value: string) => void
  clearDraft: (key: string) => void
  setDraft: (key: string, value: string) => void
}

export const useMessageComposerStore = create<MessageComposerState>((set) => ({
  cannedOpenByKey: {},
  cannedQueryByKey: {},
  drafts: {},
  clearDraft: (key) =>
    set((state) => {
      const drafts = { ...state.drafts }
      delete drafts[key]

      return { drafts }
    }),
  setCannedOpen: (key, value) =>
    set((state) => ({
      cannedOpenByKey: {
        ...state.cannedOpenByKey,
        [key]: value,
      },
    })),
  setCannedQuery: (key, value) =>
    set((state) => ({
      cannedQueryByKey: {
        ...state.cannedQueryByKey,
        [key]: value,
      },
    })),
  setDraft: (key, value) =>
    set((state) => ({
      drafts: {
        ...state.drafts,
        [key]: value,
      },
    })),
}))
