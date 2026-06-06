import { ArrowRightIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { proofPoints, SALES_WHATSAPP_URL } from '../content'
import { ProductPreview } from './ProductPreview'

export function HeroSection() {
  return (
    <section className="relative isolate overflow-hidden border-b border-black/10 bg-[#0f1713] text-white">
      <div className="absolute inset-x-0 bottom-0 h-32 bg-[#f7f8f5]" />
      <div className="mx-auto grid min-h-[760px] max-w-7xl content-start px-5 pt-20 pb-10 sm:px-6 lg:px-8 lg:pt-28">
        <div className="relative z-10 max-w-3xl">
          <Badge className="border-white/15 bg-white/8 text-white" variant="outline">
            Managed pilot untuk UMKM yang CS-nya mulai ramai
          </Badge>
          <h1 className="mt-7 max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl lg:text-7xl">
            Satu dashboard untuk tim yang melayani customer lewat WhatsApp.
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-8 text-white/72 sm:text-lg">
            CS-HUB mengubah nomor WhatsApp bisnis menjadi workspace tim:
            ticket punya owner, agent punya queue, dan owner bisa melihat
            chat yang mulai berisiko tanpa ikut membalas semuanya.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a
              className={cn(
                buttonVariants({ size: 'lg' }),
                'h-11 bg-[#21a673] px-5 text-white hover:bg-[#1c9165]',
              )}
              href={SALES_WHATSAPP_URL}
              rel="noreferrer"
              target="_blank"
            >
              Book demo
              <ArrowRightIcon className="size-4" />
            </a>
            <a
              className={cn(
                buttonVariants({ variant: 'outline', size: 'lg' }),
                'h-11 border-white/20 bg-white/5 px-5 text-white hover:bg-white/10 hover:text-white',
              )}
              href="#pricing"
            >
              Lihat pricing
            </a>
          </div>
          <dl className="mt-10 grid gap-3 sm:grid-cols-3">
            {proofPoints.map(([value, label]) => (
              <div
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3"
                key={value}
              >
                <dt className="text-lg font-semibold tabular-nums">{value}</dt>
                <dd className="mt-1 text-xs leading-5 text-white/62">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative z-10 mt-14 lg:mt-10">
          <ProductPreview />
        </div>
      </div>
    </section>
  )
}
