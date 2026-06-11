import type { ComponentProps } from 'react'
import { SignIn } from '@clerk/clerk-react'
import { dark } from '@clerk/themes'

type PowerAiClerkAppearance = NonNullable<ComponentProps<typeof SignIn>['appearance']>

function buildClerkAppearance(isDark: boolean): PowerAiClerkAppearance {
  return {
    baseTheme: isDark ? dark : undefined,
    layout: {
      logoPlacement: 'none',
      socialButtonsPlacement: 'top',
    },
    variables: {
      borderRadius: '0.625rem',
      fontFamily: '"Geist Variable", sans-serif',
    },
    elements: {
      footer: { display: 'none' },
      formFieldRow: { display: 'none' },
      formButtonPrimary: { display: 'none' },
      dividerRow: { display: 'none' },
      card: { display: 'flex', alignItems: 'center', justifyContent: 'center' },
      main: { display: 'flex', alignItems: 'center', justifyContent: 'center' },
      socialButtonsBlockButton: isDark
        ? {
            width: '100%',
            backgroundColor: '#ffffff',
            color: '#1a1a1a',
            border: '1px solid #d1d5db',
            '&:hover': { backgroundColor: '#f3f4f6' },
          }
        : {
            width: '100%',
            backgroundColor: '#ffffff',
            color: '#1a1a1a',
            border: '1px solid #d1d5db',
            '&:hover': { backgroundColor: '#f3f4f6' },
          },
    },
  }
}

export function useClerkAppearance() {
  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark')

  return buildClerkAppearance(isDark)
}
