import { FileTextIcon } from 'lucide-react'

export function PreviewThread() {
  return (
    <section className="flex min-h-[440px] flex-col bg-[#f7f8f5]">
      <div className="flex items-center justify-between border-b border-black/10 bg-white px-4 py-3">
        <div>
          <p className="text-sm font-semibold">Ayu Prasetya</p>
          <p className="text-xs text-[#66736c]">Assigned to Nanda</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-[#117a52]/20 bg-[#e5f5ee] px-2 py-1 text-xs font-medium text-[#117a52]">
            SLA 12m
          </span>
          <span className="rounded-full border border-black/10 px-2 py-1 text-xs text-[#52615a]">
            TKT-2048
          </span>
        </div>
      </div>

      <div className="grid flex-1 content-end gap-3 p-4">
        <div className="max-w-[78%] rounded-lg border border-black/10 bg-white p-3 shadow-sm">
          <p className="text-sm leading-6">
            Halo, saya mau cek status pesanan yang belum sampai.
          </p>
          <p className="mt-2 text-xs text-[#66736c]">Customer, 09:42</p>
        </div>
        <div className="ml-auto max-w-[78%] rounded-lg bg-[#117a52] p-3 text-white shadow-sm">
          <p className="text-sm leading-6">
            Baik, kami cek dulu nomor ordernya. Boleh kirim invoice?
          </p>
          <p className="mt-2 text-xs text-white/70">Agent, 09:44</p>
        </div>
        <div className="max-w-[86%] rounded-lg border border-amber-200 bg-amber-50 p-3">
          <div className="flex items-center gap-2">
            <FileTextIcon className="size-4 text-amber-700" />
            <p className="text-xs font-medium text-amber-800">Internal note</p>
          </div>
          <p className="mt-2 text-sm leading-6 text-amber-950">
            Follow up warehouse sebelum jam 12.
          </p>
        </div>
      </div>

      <div className="border-t border-black/10 bg-white p-3">
        <div className="flex items-center gap-2 rounded-lg border border-black/10 bg-[#f7f8f5] px-3 py-2">
          <span className="h-2 flex-1 rounded-full bg-black/10" />
          <span className="rounded-md bg-[#117a52] px-3 py-1 text-xs font-medium text-white">
            Send
          </span>
        </div>
      </div>
    </section>
  )
}
