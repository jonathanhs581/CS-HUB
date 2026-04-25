import { create } from 'zustand'

type MessageComposerState = {
  drafts: Record<string, string>
  clearDraft: (key: string) => void
  setDraft: (key: string, value: string) => void
}

export const useMessageComposerStore = create<MessageComposerState>((set) => ({
  drafts: {},
  clearDraft: (key) =>
    set((state) => {
      const drafts = { ...state.drafts }
      delete drafts[key]

      return { drafts }
    }),
  setDraft: (key, value) =>
    set((state) => ({
      drafts: {
        ...state.drafts,
        [key]: value,
      },
    })),
}))
