import { Link, Outlet } from 'react-router-dom'

export function AppLayout() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <Link className="app-brand" to="/">
          Power AI
        </Link>
        <nav className="app-nav" aria-label="Primary navigation">
          <Link to="/">Dashboard</Link>
        </nav>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  )
}
