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
  { href: '#workflow', label: 'Workflow' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
]

export const problemPoints = [
  'Chat customer kelewat.',
  'Owner sulit melihat siapa menangani siapa.',
  'Agent mengulang jawaban yang sama.',
  'Tidak ada data response time.',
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
  'Kami setup dashboard',
  'Bisnis scan WhatsApp sendiri',
  'Invite agent',
  'Mulai handle chat dari shared inbox',
]

export const pricingPlans = [
  {
    name: 'Starter',
    price: 'Rp499rb',
    description: 'Untuk bisnis kecil yang mulai merapikan operasional CS.',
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
    question: 'Apakah data saya bercampur dengan bisnis lain?',
    answer:
      'Untuk pilot awal, setup dilakukan secara managed. Boundary data dan akses akan dijelaskan sebelum onboarding dimulai.',
  },
]
