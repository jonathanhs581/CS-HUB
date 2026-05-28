import { cn } from '@/lib/utils'

const tickets = [
  { name: 'Ayu Prasetya', tag: 'urgent', status: 'Open', sla: '12m', active: true },
  { name: 'Bima Store', tag: 'billing', status: 'Open', sla: '22m' },
  { name: 'Raka Travel', tag: 'refund', status: 'Open', sla: '41m' },
  { name: 'Dina Clinic', tag: 'general', status: 'Closed', sla: 'done' },
]

export function PreviewQueue() {
  return (
    <section className="border-r border-black/10 bg-white">
      <div className="border-b border-black/10 p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Ticket queue</p>
          <span className="text-xs text-[#66736c]">42 open</span>
        </div>
        <div className="mt-3 rounded-md border border-black/10 bg-[#f7f8f5] px-3 py-2 text-sm text-[#66736c]">
          Search customer or ticket
        </div>
      </div>

      <div className="grid">
        {tickets.map((ticket) => (
          <div
            className={cn(
              'border-b border-black/10 p-4',
              ticket.active ? 'bg-[#edf8f2]' : 'bg-white',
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
                    : 'bg-[#e5f5ee] text-[#117a52]',
                )}
              >
                {ticket.sla}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="rounded-full bg-[#eef1ec] px-2 py-0.5 text-xs text-[#52615a]">
                {ticket.tag}
              </span>
              <span className="rounded-full border border-black/10 px-2 py-0.5 text-xs text-[#52615a]">
                {ticket.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
