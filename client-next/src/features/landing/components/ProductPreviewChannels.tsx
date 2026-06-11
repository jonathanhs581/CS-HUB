import { MessageSquareIcon, WorkflowIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

export function PreviewChannels() {
  return (
    <aside className="hidden border-r border-neutral-200 bg-neutral-100 p-4 lg:block">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          WhatsApp channels
        </p>
        <span className="rounded-md bg-neutral-950 px-2 py-1 text-xs font-medium text-white">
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
                ? 'border-neutral-300 bg-white'
                : 'border-neutral-200 bg-white/60',
            )}
            key={String(name)}
          >
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-md bg-neutral-100 text-neutral-600">
                <MessageSquareIcon className="size-3.5" />
              </span>
              <p className="truncate text-sm font-medium">{name}</p>
              <span
                className={cn(
                  'ml-auto size-2 rounded-full',
                  active ? 'bg-neutral-950' : 'bg-amber-500',
                )}
              />
            </div>
            <p className="mt-2 text-xs text-neutral-500">{status}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-3">
        <div className="flex items-center gap-2">
          <WorkflowIcon className="size-4 text-neutral-700" />
          <p className="text-sm font-medium">Auto assignment</p>
        </div>
        <p className="mt-2 text-xs leading-5 text-neutral-500">
          Queue dibagi ke agent yang sedang online dan masih punya kapasitas.
        </p>
      </div>
    </aside>
  )
}
