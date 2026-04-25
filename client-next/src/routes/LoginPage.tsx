import { Link } from 'react-router-dom'

export function LoginPage() {
  return (
    <main className="auth-page">
      <section className="auth-panel">
        <p className="eyebrow">Power AI</p>
        <h1>Sign in</h1>
        <p className="muted">
          Clerk authentication will be mounted here during the auth migration.
        </p>
        <Link to="/">Continue to dashboard</Link>
      </section>
    </main>
  )
}
