'use client'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PageHero } from '@/components/site/PageParts'
import { APP_URL, I, Reveal, SpotCard, Stagger, StaggerItem } from '@/components/site/primitives'
import { BrandLogo } from '@/components/ui/BrandLogo'

const values = [
  { Icon: I.Heart, title: 'Built for Bangladesh', body: 'Designed from the ground up for the Bangladeshi rental market — local currency, local workflows, and Bengali language support.' },
  { Icon: I.Zap, title: 'Automation First', body: 'Monthly bill generation, reminders, receipts — automated so property managers can focus on what matters.' },
  { Icon: I.Shield, title: 'Secure by Default', body: 'All data is encrypted at rest and in transit using industry-standard infrastructure.' },
  { Icon: I.Users, title: 'Real Support', body: 'A small, responsive team. When you have a question, a real person answers — no bots, no endless ticket queues.' },
]

export default function AboutPage() {
  return (
    <PublicLayout>
      <PageHero
        eyebrow="About us"
        title={<>We make managing<br />properties <span style={{ color: 'var(--brand)' }}>simple.</span></>}
        lead="Bari Shamlai started because managing a building in Bangladesh was unnecessarily painful — scattered spreadsheets, missed payments, and no central record of anything. We built the tool we wished existed."
      />

      {/* Mission + story */}
      <section className="section-tight" style={{ paddingTop: 24 }}>
        <div className="container">
          <div className="grid-2">
            <Reveal style={{ display: 'flex' }}>
              <div className="card" style={{ flex: 1, padding: 40 }}>
                <span className="eyebrow">Our mission</span>
                <p className="lead" style={{ marginTop: 20, color: 'var(--ink)' }}>
                  To give every building owner and manager in Bangladesh a modern, affordable tool to run their property — without needing an accountant, a spreadsheet expert, or a full-time administrator.
                </p>
              </div>
            </Reveal>
            <Reveal delay={0.1} style={{ display: 'flex' }}>
              <div className="card" style={{ flex: 1, padding: 40, background: 'linear-gradient(160deg, var(--g-700), var(--g-900))', border: 0, color: '#E8F5F0' }}>
                <span className="eyebrow" style={{ color: 'var(--g-200)', background: 'rgba(93,202,165,0.1)', borderColor: 'rgba(93,202,165,0.25)' }}>Our story</span>
                <p className="lead" style={{ marginTop: 20, color: 'rgba(232,245,240,0.85)' }}>
                  Founded in 2024, Bari Shamlai grew out of the frustration of managing a multi-unit building with nothing but a notebook and WhatsApp messages. We built something better — a platform that handles billing, payments, messaging, and reporting all in one place.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="section">
        <div className="container">
          <div className="sec-head center">
            <Reveal><span className="eyebrow">Values</span></Reveal>
            <Reveal delay={0.05}><h2 className="h-section">What we stand for</h2></Reveal>
          </div>
          <Stagger className="grid-4">
            {values.map(({ Icon, title, body }) => (
              <StaggerItem key={title} style={{ display: 'flex' }}>
                <SpotCard style={{ flex: 1, padding: 28 }}>
                  <span className="icon-tile"><Icon size={20} /></span>
                  <h3 className="h-card" style={{ marginTop: 20 }}>{title}</h3>
                  <p className="muted" style={{ marginTop: 8, fontSize: 14.5, lineHeight: 1.65 }}>{body}</p>
                </SpotCard>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>

      {/* Team */}
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="sec-head center">
            <Reveal><span className="eyebrow">Team</span></Reveal>
            <Reveal delay={0.05}><h2 className="h-section">The people behind it</h2></Reveal>
          </div>
          <Reveal style={{ display: 'flex', justifyContent: 'center' }}>
            <SpotCard style={{ padding: 36, textAlign: 'center', width: 320 }}>
              <div className="quote-av" style={{ width: 72, height: 72, fontSize: 26, margin: '0 auto' }}>T</div>
              <div className="h-card" style={{ marginTop: 18 }}>Tuhin</div>
              <div className="accent" style={{ fontSize: 13.5, fontWeight: 600, marginTop: 4 }}>Founder &amp; Developer</div>
              <p className="muted" style={{ marginTop: 12, fontSize: 14.5 }}>Building tools for people who actually manage buildings.</p>
            </SpotCard>
          </Reveal>
          <Reveal delay={0.1} style={{ textAlign: 'center', marginTop: 64 }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><BrandLogo layout="stacked" width={280} /></div>
            <div style={{ marginTop: 24, display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <a href={`${APP_URL}/signup`} className="btn btn-primary btn-lg">Start free <I.Arrow className="arrow" /></a>
              <a href="/contact" className="btn btn-secondary btn-lg">Talk to us</a>
            </div>
          </Reveal>
        </div>
      </section>
    </PublicLayout>
  )
}
