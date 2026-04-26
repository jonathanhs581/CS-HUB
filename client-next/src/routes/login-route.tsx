import { SignIn } from '@clerk/clerk-react'

import { powerAiClerkAppearance } from '@/features/auth/clerkAppearance'
import { AuthPageShell } from '@/features/auth/components/AuthPageShell'

export function LoginRoute() {
  return (
    <AuthPageShell>
      <SignIn
        appearance={powerAiClerkAppearance}
        fallbackRedirectUrl="/"
        forceRedirectUrl="/"
        path="/login"
        routing="path"
        signUpUrl="/sign-up"
      />
    </AuthPageShell>
  )
}
