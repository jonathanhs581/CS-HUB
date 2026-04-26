import type { ComponentProps } from 'react'
import { SignIn } from '@clerk/clerk-react'
import { dark } from '@clerk/themes'

type PowerAiClerkAppearance = NonNullable<ComponentProps<typeof SignIn>['appearance']>

export const powerAiClerkAppearance: PowerAiClerkAppearance = {
  baseTheme: dark,
  layout: {
    logoPlacement: 'none',
    socialButtonsPlacement: 'bottom',
  },
  variables: {
    borderRadius: '0.625rem',
    fontFamily: '"Geist Variable", sans-serif',
  },
}
