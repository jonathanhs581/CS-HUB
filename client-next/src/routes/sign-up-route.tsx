import { SignUp } from '@clerk/clerk-react'

import { powerAiClerkAppearance } from '@/features/auth/clerkAppearance'
import { AuthPageShell } from '@/features/auth/components/AuthPageShell'

export function SignUpRoute() {
  return (
    <AuthPageShell>
      <SignUp
        appearance={powerAiClerkAppearance}
        fallbackRedirectUrl="/"
        forceRedirectUrl="/"
        path="/sign-up"
        routing="path"
        signInUrl="/login"
      />
    </AuthPageShell>
  )
}
