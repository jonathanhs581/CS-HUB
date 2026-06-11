import {
  Clock3Icon,
  MessageSquareTextIcon,
  MonitorCheckIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UsersRoundIcon,
  type LucideIcon,
} from 'lucide-react'

export const SALES_WHATSAPP_URL =
  'https://wa.me/6280000000000?text=Halo%20CS-HUB%2C%20saya%20ingin%20book%20demo%20untuk%20pilot%20WhatsApp%20CS.'

export const navLinks = [
  { href: '#fitur', label: 'Fitur' },
  { href: '#pilot', label: 'Pilot' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
]

export const problemPoints = [
  'Chat masuk tidak punya owner yang jelas.',
  'Owner baru sadar ada masalah setelah customer komplain.',
  'Agent mengulang jawaban yang sama sepanjang hari.',
  'Tidak ada data response time untuk evaluasi tim.',
]

export const audiences = [
  {
    title: 'Bisnis yang order dan follow-up-nya banyak lewat WhatsApp',
    description:
      'Toko online, jasa service, travel, kursus, klinik, atau tim sales yang mulai kewalahan membaca chat satu per satu.',
  },
  {
    title: 'Owner yang butuh kontrol tanpa ikut pegang semua chat',
    description:
      'Lihat queue, agent yang sedang menangani customer, dan ticket yang mulai berisiko tanpa harus membuka WhatsApp utama.',
  },
  {
    title: 'Tim CS kecil yang ingin terlihat lebih rapi',
    description:
      'Cocok untuk 2-10 agent yang perlu assignment, notes, canned response, dan status ticket yang jelas.',
  },
  {
    title: 'Operasional yang belum siap pindah ke WhatsApp API',
    description:
      'Pilot memakai QR connection, jadi bisnis tetap memakai nomor WhatsApp yang sudah dikenal customer.',
  },
]

type LandingFeature = {
  icon: LucideIcon
  title: string
  description: string
}

export const features: LandingFeature[] = [
  {
    icon: MessageSquareTextIcon,
    title: 'Shared inbox untuk WhatsApp',
    description:
      'Semua chat masuk ke workspace tim, lengkap dengan status ticket dan konteks percakapan.',
  },
  {
    icon: UsersRoundIcon,
    title: 'Assignment agent',
    description:
      'Chat bisa dibagi ke agent yang tepat, dengan akses yang tetap terkunci per assignment.',
  },
  {
    icon: Clock3Icon,
    title: 'SLA tracking',
    description:
      'Tim tahu ticket mana yang perlu diprioritaskan sebelum customer menunggu terlalu lama.',
  },
  {
    icon: SparklesIcon,
    title: 'Canned response',
    description:
      'Jawaban berulang bisa disiapkan sebagai template supaya response tetap cepat dan konsisten.',
  },
  {
    icon: MonitorCheckIcon,
    title: 'Supervisor monitoring',
    description:
      'Pantau workload agent, queue yang belum ditangani, dan aktivitas operasional harian.',
  },
  {
    icon: ShieldCheckIcon,
    title: 'Audit log',
    description:
      'Aksi penting seperti assignment, update setting, dan close ticket tersimpan dengan jelas.',
  },
]

export const workflowSteps = [
  'Book demo',
  'Kami mapping alur CS kamu',
  'Dashboard dan role disiapkan',
  'Bisnis scan WhatsApp sendiri',
  'Tim mulai handle ticket dari shared inbox',
]

export const proofPoints = [
  ['14 hari', 'pilot terarah sebelum komit panjang'],
  ['1-2 jam', 'setup awal bersama founder'],
  ['2-10 agent', 'range tim yang paling cocok sekarang'],
]

export const pilotDeliverables = [
  'Setup dashboard dan akses admin',
  '1 nomor WhatsApp terhubung melalui QR',
  'Struktur role untuk owner, supervisor, dan agent',
  'Template canned response awal',
  'Konfigurasi SLA dan basic monitoring',
  'Review workflow setelah pilot berjalan',
]

export const trustPoints = [
  {
    title: 'Nomor WhatsApp tetap milik bisnis',
    description:
      'Bisnis melakukan scan QR sendiri saat onboarding. CS-HUB hanya menyediakan workspace operasional untuk tim.',
  },
  {
    title: 'Akses agent dibatasi',
    description:
      'Agent hanya menangani chat yang ditugaskan. Aktivitas penting seperti assignment, close ticket, dan update setting tercatat.',
  },
  {
    title: 'Managed setup, bukan self-serve lepas tangan',
    description:
      'Pilot dibantu dari setup sampai pengecekan alur kerja, supaya risiko operasional bisa dibahas sebelum dipakai lebih luas.',
  },
  {
    title: 'Data pilot dibahas sejak awal',
    description:
      'Boundary data, nomor WhatsApp, dan akses internal dijelaskan sebelum onboarding agar tidak ada ekspektasi yang abu-abu.',
  },
]

export const pricingPlans = [
  {
    name: 'Starter',
    price: 'Rp499rb',
    description: 'Untuk bisnis kecil yang mulai merapikan operasional CS.',
    bestFor: 'Owner yang ingin satu nomor WA lebih terkontrol.',
    features: [
      '1 nomor WhatsApp',
      'Sampai 3 agent',
      'Shared inbox',
      'Assignment ticket',
      'Canned response',
      'Basic dashboard',
    ],
  },
  {
    name: 'Team',
    price: 'Rp999rb',
    description: 'Untuk tim yang butuh monitoring dan kontrol harian.',
    bestFor: 'Tim CS aktif yang butuh assignment dan SLA.',
    featured: true,
    features: [
      'Sampai 2 nomor WhatsApp',
      'Sampai 10 agent',
      'Supervisor monitoring',
      'SLA tracking',
      'Audit log',
      'Priority setup',
    ],
  },
  {
    name: 'Business',
    price: 'Mulai Rp1,999jt',
    description: 'Untuk operasional yang butuh setup dan reporting lebih dekat.',
    bestFor: 'Bisnis dengan beberapa nomor atau proses lebih kompleks.',
    features: [
      'Multi nomor WhatsApp',
      'Training tim',
      'Reporting periodik',
      'Workflow konsultasi',
      'Support lebih dekat',
      'Setup prioritas',
    ],
  },
]

export const faqs = [
  {
    question: 'Apakah CS-HUB memakai WhatsApp Official API?',
    answer:
      'CS-HUB bukan WhatsApp Official API. Untuk pilot ini, bisnis menghubungkan nomor WhatsApp mereka melalui QR, lalu tim menggunakan dashboard sebagai inbox operasional.',
  },
  {
    question: 'Apakah customer harus pindah dari WhatsApp?',
    answer:
      'Tidak. Customer tetap chat ke nomor WhatsApp bisnis seperti biasa. Yang berubah adalah cara tim internal menangani chat tersebut.',
  },
  {
    question: 'Apakah perlu install aplikasi di komputer agent?',
    answer:
      'Tidak. Agent bekerja dari dashboard web. Selama browser dan koneksi internet tersedia, tim bisa mulai menangani ticket.',
  },
  {
    question: 'Bagaimana proses pilot berjalan?',
    answer:
      'Kami bantu setup dashboard, bisnis scan nomor WhatsApp sendiri, lalu admin mengundang agent yang akan memakai workspace.',
  },
  {
    question: 'Apa yang didapat dalam pilot 14 hari?',
    answer:
      'Pilot mencakup setup dashboard, koneksi satu nomor WhatsApp, role untuk tim, canned response awal, SLA dasar, dan review workflow setelah digunakan.',
  },
  {
    question: 'Apakah data saya bercampur dengan bisnis lain?',
    answer:
      'Untuk pilot awal, setup dilakukan secara managed. Boundary data dan akses akan dijelaskan sebelum onboarding dimulai.',
  },
  {
    question: 'Apakah ini sudah cocok untuk self-serve SaaS?',
    answer:
      'Belum. CS-HUB dijual sebagai managed pilot terlebih dahulu, supaya setup, akses, dan workflow bisa dipastikan cocok sebelum dipakai lebih luas.',
  },
]
