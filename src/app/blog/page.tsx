'use client'
import Link from 'next/link'
import Image from 'next/image'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { useLang } from '@/components/layout/LanguageContext'
import { PageHero } from '@/components/site/PageParts'
import { I, Reveal, SpotCard, Stagger, StaggerItem } from '@/components/site/primitives'
import { posts, type Post } from './posts'
import type { Lang } from '@/lib/i18n'

function formatDate(dateStr: string, lang: Lang) {
  const date = new Date(dateStr)
  if (lang === 'bn') {
    const bn = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
    return `${date.getDate()} ${bn[date.getMonth()]}, ${date.getFullYear()}`
  }
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function PostCard({ post, featured = false }: { post: Post; featured?: boolean }) {
  const { lang, t } = useLang()
  return (
    <Link href={`/blog/${post.slug}`} style={{ display: 'flex', height: '100%' }}>
      <SpotCard as="article" className={`post-card${featured ? ' post-featured' : ''}`} style={{ flex: 1 }}>
        <div className="post-cover">
          <Image
            src={post.coverImage}
            alt={post.coverAlt}
            fill
            style={{ objectFit: 'cover' }}
            sizes={featured ? '(max-width: 860px) 100vw, 680px' : '(max-width: 640px) 100vw, 400px'}
            priority={featured}
          />
        </div>
        <div className="post-body">
          <span className="post-cat">{post.category[lang]}</span>
          <h2 className="post-title">{post.title[lang]}</h2>
          <p className="post-excerpt">{post.excerpt[lang]}</p>
          <div className="post-meta">
            <span>{formatDate(post.date, lang)} · {post.readingTime} {t('blogMinRead')}</span>
            <span className="read">{t('blogReadMore').replace('→', '').trim()} <I.Arrow size={14} /></span>
          </div>
        </div>
      </SpotCard>
    </Link>
  )
}

export default function BlogPage() {
  const { t } = useLang()
  const sorted = [...posts].sort((a, b) => b.date.localeCompare(a.date))
  const [lead, ...rest] = sorted

  return (
    <PublicLayout>
      <PageHero eyebrow={t('blogHeroBadge')} title={t('blogHeroTitle')} lead={t('blogHeroSubtitle')} />
      <section style={{ paddingBottom: 120 }}>
        <div className="container">
          {lead && <Reveal style={{ marginBottom: 16 }}><PostCard post={lead} featured /></Reveal>}
          <Stagger className="grid-3">
            {rest.map((post) => (
              <StaggerItem key={post.slug}><PostCard post={post} /></StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>
    </PublicLayout>
  )
}
