import { SignUp } from '@clerk/clerk-react'

import { AuthPageShell } from '@/features/auth/components/AuthPageShell'

export function SignUpRoute() {
  return (
    <AuthPageShell
      description="This route is reserved for invited users. Clerk completes identity creation, then the backend resolves local role access."
      eyebrow="Invitation"
      title="Complete your invited account"
    >
      <SignUp
        fallbackRedirectUrl="/"
        forceRedirectUrl="/"
        path="/sign-up"
        routing="path"
        signInUrl="/login"
      />
    </AuthPageShell>
  )
}
