import type { CannedResponseInput } from './types'

export const cannedCategoryOptions = [
  'general',
  'billing',
  'technical',
  'complaint',
  'refund',
]

export const emptyCannedResponseInput: CannedResponseInput = {
  category: 'general',
  content: '',
  session_id: null,
  shortcut: '/',
  title: '',
}
