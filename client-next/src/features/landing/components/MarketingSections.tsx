import { CheckIcon } from 'lucide-react'

import { features, problemPoints, workflowSteps } from '../content'

export function ProblemSection() {
  return (
    <section className="border-b border-black/10 bg-[#f7f8f5] px-5 py-24 sm:px-6 lg:px-8">
      <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#117a52]">
            Problem
          </p>
          <h2 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Saat semua chat masuk ke satu nomor, kontrol cepat hilang.
          </h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {problemPoints.map((point) => (
            <div
              className="rounded-xl border border-black/10 bg-white p-5 shadow-sm shadow-black/[0.03]"
              key={point}
            >
              <CheckIcon className="size-5 text-[#117a52]" />
              <p className="mt-5 text-lg font-medium">{point}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function SolutionSection() {
  return (
    <section className="bg-white px-5 py-24 sm:px-6 lg:px-8">
      <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1fr_0.9fr] lg:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#117a52]">
            Solution
          </p>
          <h2 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Tetap pakai WhatsApp. Operasionalnya yang dibuat rapi.
          </h2>
          <p className="mt-6 max-w-2xl text-base leading-8 text-[#52615a]">
            CS-HUB memberi tim CS shared inbox, assignment, internal notes,
            canned response, SLA tracking, dan monitoring dalam satu workspace.
          </p>
        </div>

        <div className="rounded-2xl border border-black/10 bg-[#111a15] p-5 text-white shadow-xl shadow-black/10">
          <div className="grid gap-3">
            {[
              ['Queue yang terlihat', 'Ticket baru langsung masuk ke daftar prioritas.'],
              ['Agent yang jelas', 'Setiap percakapan punya owner dan status.'],
              ['Konteks tetap utuh', 'Notes, media, dan riwayat tetap berada di ticket.'],
            ].map(([title, description]) => (
              <div className="rounded-xl border border-white/10 bg-white/6 p-4" key={title}>
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-2 text-sm leading-6 text-white/65">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export function FeatureSection() {
  return (
    <section className="border-y border-black/10 bg-[#f7f8f5] px-5 py-24 sm:px-6 lg:px-8" id="fitur">
      <div className="mx-auto max-w-7xl">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#117a52]">
            Fitur
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Dibuat untuk operasional CS harian, bukan sekadar inbox.
          </h2>
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <div
              className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm shadow-black/[0.03]"
              key={feature.title}
            >
              <feature.icon className="size-6 text-[#117a52]" />
              <h3 className="mt-6 text-lg font-semibold">{feature.title}</h3>
              <p className="mt-3 text-sm leading-7 text-[#52615a]">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function WorkflowSection() {
  return (
    <section className="bg-white px-5 py-24 sm:px-6 lg:px-8" id="workflow">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#117a52]">
              Workflow
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
              Pilot dibantu setup, jadi tim bisa fokus mencoba workflow nyata.
            </h2>
          </div>

          <div className="grid gap-3">
            {workflowSteps.map((step, index) => (
              <div
                className="grid grid-cols-[48px_1fr] items-center gap-4 rounded-xl border border-black/10 bg-[#f7f8f5] p-4"
                key={step}
              >
                <span className="grid size-10 place-items-center rounded-lg bg-[#17201b] text-sm font-semibold text-white">
                  {index + 1}
                </span>
                <p className="text-lg font-medium">{step}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
