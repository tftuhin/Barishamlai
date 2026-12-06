'use client'
import Link from 'next/link'
import Image from 'next/image'
import { motion } from 'framer-motion'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { useLang } from '@/components/layout/LanguageContext'
import { APP_URL, EASE, I, Reveal, SpotCard } from '@/components/site/primitives'
import { getPost, posts } from '../posts'
import type { Lang } from '@/lib/i18n'

function formatDate(dateStr: string, lang: Lang) {
  const date = new Date(dateStr)
  if (lang === 'bn') {
    const months = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
    return `${date.getDate()} ${months[date.getMonth()]}, ${date.getFullYear()}`
  }
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Inline bold (**text**) */
function parseInline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  )
}

const isTableRow = (line: string) => { const t = line.trim(); return t.startsWith('|') && t.endsWith('|') }
const isSeparatorRow = (line: string) => /^\|[\s\-:|]+\|$/.test(line.trim())
const parseTableRow = (line: string) => { const p = line.trim().split('|'); return p.slice(1, p.length - 1).map((c) => c.trim()) }

/** Minimal markdown → React (headings, lists, tables, images, callouts, rules). */
function renderContent(markdown: string): React.ReactNode[] {
  const lines = markdown.split('\n')
  const out: React.ReactNode[] = []
  let i = 0
  let list: string[] = []

  const flushList = (key: number) => {
    if (!list.length) return
    out.push(<ul key={`ul-${key}`}>{list.map((item, j) => <li key={j}>{parseInline(item)}</li>)}</ul>)
    list = []
  }

  while (i < lines.length) {
    const line = lines[i]

    if (line.startsWith('![')) {
      flushList(i)
      const m = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
      if (m) out.push(<div key={`img-${i}`} className="figure"><Image src={m[2]} alt={m[1]} fill style={{ objectFit: 'cover' }} sizes="(max-width: 760px) 100vw, 760px" /></div>)
      i++; continue
    }

    if (isTableRow(line)) {
      flushList(i)
      const block: string[] = []
      while (i < lines.length && isTableRow(lines[i])) block.push(lines[i++])
      const rows = block.filter((l) => !isSeparatorRow(l))
      if (!rows.length) continue
      const [head, ...body] = rows
      out.push(
        <div key={`tbl-${i}`} className="table-wrap">
          <table>
            <thead><tr>{parseTableRow(head).map((h, j) => <th key={j}>{parseInline(h)}</th>)}</tr></thead>
            <tbody>{body.map((r, j) => <tr key={j}>{parseTableRow(r).map((c, k) => <td key={k}>{parseInline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }

    if (line.startsWith('## ')) { flushList(i); out.push(<h2 key={i}>{line.slice(3)}</h2>); i++; continue }
    if (line.startsWith('### ')) { flushList(i); out.push(<h3 key={i}>{line.slice(4)}</h3>); i++; continue }

    if (line.startsWith('> ')) {
      flushList(i)
      const q: string[] = []
      while (i < lines.length && lines[i].startsWith('> ')) q.push(lines[i++].slice(2))
      out.push(<div key={`bq-${i}`} className="callout">{parseInline(q.join(' '))}</div>)
      continue
    }

    if (line.startsWith('---')) { flushList(i); out.push(<hr key={i} />); i++; continue }
    if (line.startsWith('- ')) { list.push(line.slice(2)); i++; continue }
    if (line.trim() === '') { flushList(i); i++; continue }

    flushList(i)
    out.push(<p key={i}>{parseInline(line)}</p>)
    i++
  }
  flushList(lines.length)
  return out
}

export default function BlogPostPage({ params }: { params: { slug: string } }) {
  const { t, lang } = useLang()
  const bn = lang === 'bn'
  const post = getPost(params.slug)
  const more = posts.filter((p) => p.slug !== params.slug).slice(0, 2)

  return (
    <PublicLayout>
      <article style={{ paddingTop: 148, paddingBottom: 96 }}>
        <div className="container-narrow">
          <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }}>
            <Link href="/blog" className="btn btn-ghost btn-sm" style={{ marginLeft: -14 }}>
              <I.ArrowLeft size={15} /> {t('blogBackToList').replace('←', '').trim()}
            </Link>
          </motion.div>

          {!post ? (
            <p className="muted" style={{ marginTop: 32 }}>{t('blogNotFound')}</p>
          ) : (
            <>
              <motion.header
                initial={{ opacity: 0, y: 20, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 0.8, ease: EASE }}
                style={{ marginTop: 28 }}
              >
                <span className="eyebrow">{post.category[lang]}</span>
                <h1 className="h-section" style={{ marginTop: 20, fontSize: 'clamp(2rem, 4.6vw, 3.2rem)' }}>{post.title[lang]}</h1>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginTop: 28, fontSize: 14, color: 'var(--muted)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, color: 'var(--ink)', fontWeight: 600 }}>
                    <span className="quote-av" style={{ width: 32, height: 32, fontSize: 13 }}>{post.author[lang][0]}</span>
                    {t('blogBy')} {post.author[lang]}
                  </span>
                  <span>{formatDate(post.date, lang)}</span>
                  <span>·</span>
                  <span>{post.readingTime} {t('blogMinRead')}</span>
                </div>
              </motion.header>
            </>
          )}
        </div>

        {post && (
          <>
            <motion.div
              className="container"
              style={{ maxWidth: 1040, marginTop: 48 }}
              initial={{ opacity: 0, y: 30, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 1, ease: EASE, delay: 0.15 }}
            >
              <div style={{ position: 'relative', aspectRatio: '16 / 8', borderRadius: 24, overflow: 'hidden', border: '1px solid var(--line)', boxShadow: 'var(--shadow-lg)' }}>
                <Image src={post.coverImage} alt={post.coverAlt} fill style={{ objectFit: 'cover' }} sizes="(max-width: 1040px) 100vw, 1040px" priority />
              </div>
            </motion.div>

            <div className="container-narrow" style={{ marginTop: 64 }}>
              <div className="prose">{renderContent(post.content[lang])}</div>

              <Reveal>
                <div className="cta-panel" style={{ padding: '56px 28px', marginTop: 72, borderRadius: 24 }}>
                  <div className="cta-beams" aria-hidden><div className="glow" /><div className="grid" /></div>
                  <h2 className="h-section" style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginTop: 0 }}>
                    {bn ? 'বাড়ি সামলাই ব্যবহার করে দেখুন' : 'Ready to simplify your building management?'}
                  </h2>
                  <p className="lead" style={{ fontSize: 16 }}>
                    {bn ? 'ফ্রিতে শুরু করুন — কার্ড লাগবে না।' : 'Start free — no credit card required.'}
                  </p>
                  <div className="cta-actions" style={{ marginTop: 28 }}>
                    <a href={`${APP_URL}/signup`} className="btn btn-light">{bn ? 'ফ্রিতে শুরু করুন' : 'Get started free'} <I.Arrow className="arrow" /></a>
                  </div>
                </div>
              </Reveal>
            </div>

            {more.length > 0 && (
              <div className="container" style={{ maxWidth: 1040, marginTop: 96 }}>
                <Reveal><h2 className="h-card" style={{ fontSize: '1.4rem', marginBottom: 20 }}>{bn ? 'আরো পড়ুন' : 'Keep reading'}</h2></Reveal>
                <div className="grid-2">
                  {more.map((p, i) => (
                    <Reveal key={p.slug} delay={i * 0.08} style={{ display: 'flex' }}>
                      <Link href={`/blog/${p.slug}`} style={{ display: 'flex', flex: 1 }}>
                        <SpotCard as="article" className="post-card" style={{ flex: 1 }}>
                          <div className="post-cover"><Image src={p.coverImage} alt={p.coverAlt} fill style={{ objectFit: 'cover' }} sizes="520px" /></div>
                          <div className="post-body">
                            <span className="post-cat">{p.category[lang]}</span>
                            <h3 className="post-title">{p.title[lang]}</h3>
                            <div className="post-meta"><span>{p.readingTime} {t('blogMinRead')}</span><span className="read"><I.Arrow size={14} /></span></div>
                          </div>
                        </SpotCard>
                      </Link>
                    </Reveal>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </article>
    </PublicLayout>
  )
}
