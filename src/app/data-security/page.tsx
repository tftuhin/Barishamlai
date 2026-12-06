'use client'
import { LegalPage, H2, P } from '@/components/site/PageParts'
import { I, SpotCard, Stagger, StaggerItem } from '@/components/site/primitives'

const measures = [
  { Icon: I.Lock,     title: 'Encryption at Rest',    body: 'All data stored in our database is encrypted at rest using AES-256. Backups are also encrypted before storage.' },
  { Icon: I.Globe,    title: 'Encryption in Transit', body: 'All communication between your browser and our servers is encrypted using TLS 1.2+. We enforce HTTPS across all endpoints.' },
  { Icon: I.Building, title: 'Secure Infrastructure', body: 'Hosted on Supabase (PostgreSQL) backed by AWS, with enterprise-grade security controls including network isolation and access logging.' },
  { Icon: I.Key,      title: 'Authentication',        body: 'Sessions are protected with cryptographically signed JWTs. Passwords are hashed with bcrypt (cost factor 12) and never stored in plain text.' },
  { Icon: I.Users,    title: 'Role-Based Access',     body: 'Every user has a role (Admin, Owner, or Tenant) with strict permissions. Users can only access data relevant to their building and role.' },
  { Icon: I.Refresh,  title: 'Regular Backups',       body: 'Database backups are performed daily and retained for 7 days. Point-in-time recovery is available for the previous 24 hours.' },
]

export default function DataSecurityPage() {
  return (
    <LegalPage
      eyebrow="Security"
      title="Data Security"
      lead="Your data and your tenants' data are your most important assets. Here's exactly how we protect them."
      before={
        <section style={{ paddingBottom: 96 }}>
          <div className="container">
            <Stagger className="grid-3">
              {measures.map(({ Icon, title, body }) => (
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
      }
    >
      <H2>Vulnerability Reporting</H2>
      <P>If you discover a security vulnerability, please report it responsibly by emailing security@barishamlai.app. We take all reports seriously and will respond within 48 hours.</P>

      <H2>Third-Party Services</H2>
      <P>We use Supabase for database hosting, Brevo for transactional email, and Vercel for application hosting. Each provider is evaluated for security compliance. We do not share data with advertising networks or data brokers.</P>

      <H2>Incident Response</H2>
      <P>In the event of a data breach affecting your personal data, we will notify you within 72 hours of becoming aware of the incident, describing what happened, what data was affected, and what steps we are taking.</P>

      <H2>Compliance</H2>
      <P>Bari Shamlai is operated in compliance with applicable Bangladeshi data protection guidelines. We continually review our practices to align with evolving best practices.</P>

      <H2>Questions</H2>
      <P>For security-related questions, email us at security@barishamlai.app.</P>
    </LegalPage>
  )
}
