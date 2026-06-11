import { ArrowRightIcon, CheckIcon } from 'lucide-react'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { buttonVariants } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

import { faqs, pricingPlans, SALES_WHATSAPP_URL } from '../content'

export function PricingSection() {
  return (
    <section className="border-y border-black/10 bg-[#111a15] px-5 py-24 text-white sm:px-6 lg:px-8" id="pricing">
      <div className="mx-auto max-w-7xl">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#71d8ae]">
            Pricing
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Mulai dari pilot kecil, lalu naik saat workflow sudah terbukti.
          </h2>
          <p className="mt-5 text-base leading-8 text-white/65">
            Setup fee Rp500rb-Rp1jt, bisa waived untuk pilot pertama.
          </p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {pricingPlans.map((plan) => (
            <div
              className={cn(
                'flex rounded-2xl border p-6',
                plan.featured
                  ? 'border-[#21a673] bg-[#173427]'
                  : 'border-white/12 bg-white/[0.04]',
              )}
              key={plan.name}
            >
              <div className="flex min-h-[440px] w-full flex-col">
                <div className="flex min-h-20 items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold">{plan.name}</h3>
                    <p className="mt-2 text-xs leading-5 text-white/55">
                      {plan.bestFor}
                    </p>
                  </div>
                  {plan.featured ? (
                    <span className="rounded-md bg-[#21a673] px-2.5 py-1 text-xs font-semibold text-white">
                      Recommended
                    </span>
                  ) : null}
                </div>
                <p className="mt-5 text-3xl font-semibold">{plan.price}</p>
                <p className="mt-3 min-h-14 text-sm leading-7 text-white/65">
                  {plan.description}
                </p>
                <Separator className="my-6 bg-white/10" />
                <div className="grid gap-3">
                  {plan.features.map((feature) => (
                    <div className="flex items-start gap-3" key={feature}>
                      <CheckIcon className="mt-0.5 size-4 text-[#71d8ae]" />
                      <p className="text-sm text-white/78">{feature}</p>
                    </div>
                  ))}
                </div>
                <a
                  className={cn(
                    buttonVariants({ variant: plan.featured ? 'default' : 'outline', size: 'sm' }),
                    'mt-auto w-full',
                    plan.featured
                      ? 'bg-[#21a673] text-white hover:bg-[#1c9165]'
                      : 'border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white',
                  )}
                  href={SALES_WHATSAPP_URL}
                  rel="noreferrer"
                  target="_blank"
                >
                  Bahas pilot
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function FaqSection() {
  return (
    <section className="bg-[#f7f8f5] px-5 py-24 sm:px-6 lg:px-8" id="faq">
      <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.75fr_1.25fr]">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#117a52]">
            FAQ
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Pertanyaan yang biasanya muncul sebelum pilot.
          </h2>
        </div>

        <Accordion className="grid gap-3">
          {faqs.map((faq) => (
            <AccordionItem
              className="rounded-xl border border-black/10 bg-white px-5 shadow-sm shadow-black/[0.03]"
              key={faq.question}
              value={faq.question}
            >
              <AccordionTrigger className="py-5 text-base hover:no-underline">
                {faq.question}
              </AccordionTrigger>
              <AccordionContent className="pb-5 text-sm leading-7 text-[#52615a]">
                {faq.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  )
}

export function FinalCtaSection() {
  return (
    <section className="bg-white px-5 py-20 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl rounded-3xl border border-black/10 bg-[#17201b] px-6 py-12 text-white sm:px-10 lg:px-14">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
              Siap melihat apakah workflow ini cocok untuk tim kamu?
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-8 text-white/65">
              Book demo singkat. Kita lihat volume chat, jumlah agent, dan
              bottleneck WhatsApp hari ini, lalu putuskan pilot yang paling
              kecil tapi bisa membuktikan value.
            </p>
          </div>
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
        </div>
      </div>
    </section>
  )
}
