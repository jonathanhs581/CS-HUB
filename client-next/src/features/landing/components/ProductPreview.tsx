import { PreviewChannels } from './ProductPreviewChannels'
import { PreviewQueue } from './ProductPreviewQueue'
import { PreviewThread } from './ProductPreviewThread'

export function ProductPreview() {
  return (
    <div className="relative rounded-[28px] border border-white/12 bg-neutral-950 p-3 shadow-2xl shadow-black/40">
      <div className="overflow-hidden rounded-[20px] border border-neutral-200 bg-neutral-50 text-neutral-950">
        <div className="grid border-b border-neutral-200 bg-white px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="flex items-center gap-2">
            <span className="size-2.5 rounded-full bg-neutral-950" />
            <p className="text-sm font-medium">CS-HUB workspace</p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-0 sm:flex">
            {[
              ['Open tickets', '42'],
              ['FRT median', '4m 18s'],
              ['SLA risk', '7'],
              ['Online agents', '8'],
            ].map(([label, value]) => (
              <div
                className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2"
                key={label}
              >
                <p className="text-[10px] uppercase tracking-wide text-neutral-500">
                  {label}
                </p>
                <p className="text-sm font-semibold">{value}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid min-h-[440px] lg:grid-cols-[230px_300px_1fr]">
          <PreviewChannels />
          <PreviewQueue />
          <PreviewThread />
        </div>
      </div>
    </div>
  )
}
