import { SignIn } from '@clerk/clerk-react'

import { useClerkAppearance } from '@/features/auth/clerkAppearance'
import { AuthPageShell } from '@/features/auth/components/AuthPageShell'

export function LoginRoute() {
  const appearance = useClerkAppearance()

  return (
    <AuthPageShell>
      <SignIn
        appearance={appearance}
        fallbackRedirectUrl="/"
        forceRedirectUrl="/"
        path="/login"
        routing="path"
      />
    </AuthPageShell>
  )
}
