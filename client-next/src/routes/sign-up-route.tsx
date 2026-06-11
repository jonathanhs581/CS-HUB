import { SignUp } from '@clerk/clerk-react'

import { useClerkAppearance } from '@/features/auth/clerkAppearance'
import { AuthPageShell } from '@/features/auth/components/AuthPageShell'

export function SignUpRoute() {
  const appearance = useClerkAppearance()

  return (
    <AuthPageShell>
      <SignUp
        appearance={appearance}
        fallbackRedirectUrl="/"
        forceRedirectUrl="/"
        path="/sign-up"
        routing="path"
        signInUrl="/login"
      />
    </AuthPageShell>
  )
}
