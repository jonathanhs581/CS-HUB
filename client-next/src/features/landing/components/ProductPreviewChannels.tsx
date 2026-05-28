import { WorkflowIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

export function PreviewChannels() {
  return (
    <aside className="hidden border-r border-black/10 bg-[#eef1ec] p-4 lg:block">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#66736c]">
          WhatsApp channels
        </p>
        <span className="rounded-md bg-[#117a52] px-2 py-1 text-xs font-medium text-white">
          3
        </span>
      </div>

      <div className="mt-5 grid gap-2">
        {[
          ['Sales WA', 'Connected', true],
          ['Support WA', 'Connected', true],
          ['After-sales', 'Scanning', false],
        ].map(([name, status, active]) => (
          <div
            className={cn(
              'rounded-lg border p-3',
              active
                ? 'border-[#117a52]/20 bg-white'
                : 'border-black/10 bg-white/55',
            )}
            key={String(name)}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-sm font-medium">{name}</p>
              <span
                className={cn(
                  'size-2 rounded-full',
                  active ? 'bg-[#21a673]' : 'bg-amber-500',
                )}
              />
            </div>
            <p className="mt-1 text-xs text-[#66736c]">{status}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-lg border border-black/10 bg-white p-3">
        <div className="flex items-center gap-2">
          <WorkflowIcon className="size-4 text-[#117a52]" />
          <p className="text-sm font-medium">Auto assignment</p>
        </div>
        <p className="mt-2 text-xs leading-5 text-[#66736c]">
          Queue dibagi ke agent yang sedang online dan masih punya kapasitas.
        </p>
      </div>
    </aside>
  )
}
