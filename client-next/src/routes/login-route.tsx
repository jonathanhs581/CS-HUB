import { SignIn } from '@clerk/clerk-react'

import { AuthPageShell } from '@/features/auth/components/AuthPageShell'

export function LoginRoute() {
  return (
    <AuthPageShell
      description="Authenticate with Clerk, then load the matching backend account and role."
      eyebrow="Authentication"
      title="Sign in to Power AI"
    >
      <SignIn
        fallbackRedirectUrl="/"
        forceRedirectUrl="/"
        path="/login"
        routing="path"
        signUpUrl="/sign-up"
      />
    </AuthPageShell>
  )
}
