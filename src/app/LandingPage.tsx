'use client'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Hero } from '@/components/site/landing/Hero'
import { Marquee, Stats, Compare } from '@/components/site/landing/Sections'
import { Features } from '@/components/site/landing/Features'
import { Steps, Roles } from '@/components/site/landing/Steps'
import { Pricing, Testimonials, Faq, FinalCta } from '@/components/site/landing/Closing'

export function LandingPage() {
  return (
    <PublicLayout>
      <Hero />
      <Marquee />
      <Stats />
      <Compare />
      <Features />
      <Steps />
      <Roles />
      <Pricing />
      <Testimonials />
      <Faq />
      <FinalCta />
    </PublicLayout>
  )
}
