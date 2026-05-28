import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { navLinks, SALES_WHATSAPP_URL } from '../content'

export function LandingNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-black/10 bg-[#f7f8f5]/90 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-6 lg:px-8">
        <a className="flex items-center gap-3" href="/landing">
          <span className="grid size-9 place-items-center rounded-lg bg-[#17201b] text-sm font-semibold text-white">
            CS
          </span>
          <span className="text-sm font-semibold tracking-tight">CS-HUB</span>
        </a>

        <div className="hidden items-center gap-7 md:flex">
          {navLinks.map((link) => (
            <a
              className="text-sm text-[#52615a] transition-colors hover:text-[#17201b]"
              href={link.href}
              key={link.href}
            >
              {link.label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <a
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'hidden text-[#52615a] hover:text-[#17201b] sm:inline-flex',
            )}
            href="/login"
          >
            Login
          </a>
          <a
            className={cn(
              buttonVariants({ size: 'sm' }),
              'bg-[#117a52] text-white hover:bg-[#0f6d49]',
            )}
            href={SALES_WHATSAPP_URL}
            rel="noreferrer"
            target="_blank"
          >
            Book demo
          </a>
        </div>
      </nav>
    </header>
  )
}
