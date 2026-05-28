import { cn } from '@/lib/utils'

const tickets = [
  { name: 'Ayu Prasetya', tag: 'urgent', status: 'Open', sla: '12m', active: true },
  { name: 'Bima Store', tag: 'billing', status: 'Open', sla: '22m' },
  { name: 'Raka Travel', tag: 'refund', status: 'Open', sla: '41m' },
  { name: 'Dina Clinic', tag: 'general', status: 'Closed', sla: 'done' },
]

export function PreviewQueue() {
  return (
    <section className="border-r border-neutral-200 bg-white">
      <div className="border-b border-neutral-200 p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Ticket queue</p>
          <span className="text-xs text-neutral-500">42 open</span>
        </div>
        <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-500">
          Search customer or ticket
        </div>
      </div>

      <div className="grid">
        {tickets.map((ticket) => (
          <div
            className={cn(
              'border-b border-neutral-200 p-4',
              ticket.active ? 'bg-neutral-100' : 'bg-white',
            )}
            key={ticket.name}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-sm font-medium">{ticket.name}</p>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium',
                  ticket.sla === '41m'
                    ? 'bg-amber-100 text-amber-800'
                    : 'border border-neutral-200 bg-white text-neutral-700',
                )}
              >
                {ticket.sla}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
                {ticket.tag}
              </span>
              <span className="rounded-full border border-neutral-200 px-2 py-0.5 text-xs text-neutral-600">
                {ticket.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
