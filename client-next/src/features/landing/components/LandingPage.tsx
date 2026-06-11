import { HeroSection } from './HeroSection'
import { LandingNav } from './LandingNav'
import {
  AudienceSection,
  FeatureSection,
  PilotSection,
  ProblemSection,
  SolutionSection,
  TrustSection,
  WorkflowSection,
} from './MarketingSections'
import {
  FaqSection,
  FinalCtaSection,
  PricingSection,
} from './PricingFaqSections'

export function LandingPage() {
  return (
    <main className="min-h-screen bg-[#f7f8f5] text-[#17201b]">
      <LandingNav />
      <HeroSection />
      <ProblemSection />
      <SolutionSection />
      <AudienceSection />
      <FeatureSection />
      <WorkflowSection />
      <PilotSection />
      <TrustSection />
      <PricingSection />
      <FaqSection />
      <FinalCtaSection />
    </main>
  )
}
