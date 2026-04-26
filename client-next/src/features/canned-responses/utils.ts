import type { CannedResponseInput } from './types'

export const cannedCategoryOptions = [
  'umum',
  'billing',
  'teknis',
  'komplain',
  'refund',
]

export const emptyCannedResponseInput: CannedResponseInput = {
  category: 'umum',
  content: '',
  session_id: null,
  shortcut: '/',
  title: '',
}
