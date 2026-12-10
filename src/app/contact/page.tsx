'use client'
import { useState } from 'react'
import { BotTrap, RecaptchaNotice, useBotFields } from '@/components/ui/BotTrap'
import { recaptchaToken } from '@/lib/recaptcha'
import { AnimatePresence, motion } from 'framer-motion'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PageHero } from '@/components/site/PageParts'
import { WhatsAppLink } from '@/components/layout/WhatsAppLink'
import { EASE, I, Reveal, Stagger, StaggerItem } from '@/components/site/primitives'

const contacts = [
  { Icon: I.Mail, label: 'Email', value: 'support@barishamlai.app', href: 'mailto:support@barishamlai.app' },
  { Icon: I.Pin, label: 'Based in', value: 'Dhaka, Bangladesh' },
  { Icon: I.Clock, label: 'Response time', value: 'Usually within 24 hours' },
]

function ContactForm() {
  const [state, setState] = useState<{ submitting: boolean; succeeded: boolean; error: string }>({ submitting: false, succeeded: false, error: '' })
  const [trap, setTrap] = useState('')
  const bot = useBotFields()

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setState({ submitting: true, succeeded: false, error: '' })
    const f = new FormData(form)
    try {
      const r = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: f.get('name'), email: f.get('email'), subject: f.get('subject'), message: f.get('message'), hp: trap, t: bot.elapsed(), captcha: await recaptchaToken('contact') }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.')
      setState({ submitting: false, succeeded: true, error: '' })
    } catch (err) {
      setState({ submitting: false, succeeded: false, error: err instanceof Error ? err.message : 'Something went wrong. Please try again.' })
    }
  }

  return (
    <div className="card" style={{ padding: 32, boxShadow: 'var(--shadow-md)', position: 'relative', overflow: 'hidden' }}>
      <AnimatePresence mode="wait">
        {state.succeeded ? (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: EASE }}
            style={{ textAlign: 'center', padding: '56px 12px' }}
          >
            <motion.span
              initial={{ scale: 0 }} animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 15, delay: 0.1 }}
              style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--g-500)', color: '#fff', display: 'inline-grid', placeItems: 'center' }}
            >
              <I.Check size={30} />
            </motion.span>
            <h3 className="h-card" style={{ marginTop: 22, fontSize: '1.4rem' }}>Message sent!</h3>
            <p className="muted" style={{ marginTop: 8 }}>Thanks for reaching out. We&apos;ll get back to you within 24 hours.</p>
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={handleSubmit} exit={{ opacity: 0, y: -10 }} style={{ display: 'grid', gap: 18 }}>
            <BotTrap onChange={setTrap} />
            <div className="grid-2" style={{ gap: 18 }}>
              <div className="field">
                <label htmlFor="name">Name</label>
                <input id="name" className="input" type="text" name="name" required placeholder="Your name" />
              </div>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" className="input" type="email" name="email" required placeholder="you@example.com" />
              </div>
            </div>
            <div className="field">
              <label htmlFor="subject">Subject</label>
              <input id="subject" className="input" type="text" name="subject" required placeholder="What's this about?" />
            </div>
            <div className="field">
              <label htmlFor="message">Message</label>
              <textarea id="message" className="input" name="message" required rows={6} placeholder="Tell us how we can help…" />
            </div>
            {state.error && <p className="field-error" role="alert">{state.error}</p>}
            <button type="submit" className="btn btn-primary btn-lg" disabled={state.submitting} style={{ width: '100%', opacity: state.submitting ? 0.7 : 1 }}>
              {state.submitting ? 'Sending…' : <>Send message <I.Arrow className="arrow" /></>}
            </button>
            <RecaptchaNotice style={{ margin: 0 }} />
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function ContactPage() {
  return (
    <PublicLayout>
      <PageHero
        eyebrow="Contact us"
        title={<>We&apos;d love to<br />hear from you.</>}
        lead="Have a question, feedback, or need support? Send us a message and we'll get back to you as quickly as we can."
      />
      <section style={{ paddingBottom: 120 }}>
        <div className="container" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 48, alignItems: 'start', maxWidth: 1080 }}>
          <div>
            <Stagger style={{ display: 'grid', gap: 12 }}>
              {contacts.map(({ Icon, label, value, href }) => (
                <StaggerItem key={label}>
                  <a href={href} className="card" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '18px 20px', cursor: href ? 'pointer' : 'default' }}>
                    <span className="icon-tile"><Icon size={19} /></span>
                    <span>
                      <span className="muted" style={{ display: 'block', fontSize: 12.5, fontWeight: 600 }}>{label}</span>
                      <span style={{ display: 'block', fontWeight: 600, color: 'var(--ink)' }}>{value}</span>
                    </span>
                  </a>
                </StaggerItem>
              ))}
            </Stagger>
            <Reveal delay={0.15}><WhatsAppLink /></Reveal>
            <Reveal delay={0.2}>
              <p className="muted" style={{ marginTop: 24, fontSize: 14.5, lineHeight: 1.7, padding: '0 4px' }}>
                For billing issues or account problems, please include your building name and registered email so we can help you faster.
              </p>
            </Reveal>
          </div>
          <Reveal delay={0.1}><ContactForm /></Reveal>
        </div>
      </section>
    </PublicLayout>
  )
}
