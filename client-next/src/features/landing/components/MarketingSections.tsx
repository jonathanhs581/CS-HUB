import { CheckIcon } from 'lucide-react'

import {
  audiences,
  features,
  pilotDeliverables,
  problemPoints,
  trustPoints,
  workflowSteps,
} from '../content'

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
            CS-HUB tidak meminta customer pindah channel. Customer tetap chat
            lewat WhatsApp, sementara tim internal bekerja dengan ticket,
            assignment, notes, template, SLA, dan monitoring.
          </p>
        </div>

        <div className="rounded-2xl border border-black/10 bg-[#111a15] p-5 text-white shadow-xl shadow-black/10">
          <div className="grid gap-3">
            {[
              ['Queue yang terlihat', 'Ticket baru langsung masuk ke daftar prioritas.'],
              ['Owner chat yang jelas', 'Setiap percakapan punya agent, status, dan SLA.'],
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

export function AudienceSection() {
  return (
    <section className="border-y border-black/10 bg-[#f7f8f5] px-5 py-24 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#117a52]">
            Cocok untuk siapa
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Untuk bisnis yang masih menjual, melayani, dan follow-up lewat WhatsApp.
          </h2>
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {audiences.map((audience) => (
            <div
              className="rounded-2xl border border-black/10 bg-white p-6 shadow-sm shadow-black/[0.03]"
              key={audience.title}
            >
              <h3 className="text-lg font-semibold">{audience.title}</h3>
              <p className="mt-4 text-sm leading-7 text-[#52615a]">
                {audience.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function FeatureSection() {
  return (
    <section className="bg-white px-5 py-24 sm:px-6 lg:px-8" id="fitur">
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
              className="rounded-xl border border-black/10 bg-white p-6 transition-colors hover:border-[#117a52]/30 hover:bg-[#fbfcf9]"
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
    <section className="border-y border-black/10 bg-[#f7f8f5] px-5 py-24 sm:px-6 lg:px-8" id="workflow">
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
                className="grid grid-cols-[48px_1fr] items-center gap-4 rounded-xl border border-black/10 bg-white p-4"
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

export function PilotSection() {
  return (
    <section className="bg-[#111a15] px-5 py-24 text-white sm:px-6 lg:px-8" id="pilot">
      <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#71d8ae]">
            Pilot 14 hari
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Bukan cuma dikasih akses. Pilot dibantu sampai alurnya kebaca.
          </h2>
          <p className="mt-6 text-base leading-8 text-white/65">
            Target pilot sederhana: melihat apakah shared inbox, assignment,
            notes, dan SLA benar-benar membuat kerja tim CS lebih terkontrol.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {pilotDeliverables.map((item, index) => (
            <div
              className="rounded-2xl border border-white/12 bg-white/[0.04] p-5"
              key={item}
            >
              <span className="grid size-9 place-items-center rounded-lg bg-white text-sm font-semibold text-[#17201b]">
                {index + 1}
              </span>
              <p className="mt-5 text-sm font-medium leading-7 text-white/82">
                {item}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function TrustSection() {
  return (
    <section className="border-y border-black/10 bg-white px-5 py-24 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-10 lg:grid-cols-[0.78fr_1.22fr] lg:items-start">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#117a52]">
              Trust
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
              Jelas dari awal soal nomor WhatsApp, akses, dan data.
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {trustPoints.map((point) => (
              <div
                className="rounded-2xl border border-black/10 bg-[#f7f8f5] p-6"
                key={point.title}
              >
                <CheckIcon className="size-5 text-[#117a52]" />
                <h3 className="mt-5 text-lg font-semibold">{point.title}</h3>
                <p className="mt-3 text-sm leading-7 text-[#52615a]">
                  {point.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
