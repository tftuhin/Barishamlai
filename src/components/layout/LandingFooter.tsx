'use client'
import { useLang } from '@/components/layout/LanguageContext'
import { APP_URL, MAIN_URL, Reveal } from '@/components/site/primitives'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { WhatsAppLink } from '@/components/layout/WhatsAppLink'

export function LandingFooter() {
  const { lang, t } = useLang()

  const cols = [
    {
      title: t('landFooterProduct'),
      links: [
        [t('landFooterFeatures'), `${MAIN_URL}/#features`],
        [t('landFooterHowItWorks'), `${MAIN_URL}/#how`],
        [t('landFooterPricing'), `${MAIN_URL}/#pricing`],
        [t('landFooterFAQ'), `${MAIN_URL}/#faq`],
        [t('landFooterBlog'), `${MAIN_URL}/blog`],
      ],
    },
    {
      title: t('landFooterAccount'),
      links: [
        [t('landFooterSignUp'), `${APP_URL}/signup`],
        [t('landFooterSignIn'), `${APP_URL}/login`],
        [t('landFooterAbout'), `${MAIN_URL}/about`],
        [t('landFooterContact'), `${MAIN_URL}/contact`],
      ],
    },
    {
      title: t('landFooterLegal'),
      links: [
        [t('landFooterPrivacy'), `${MAIN_URL}/privacy`],
        [t('landFooterTerms'), `${MAIN_URL}/terms`],
        [t('landFooterRefund'), `${MAIN_URL}/refund`],
        [t('landFooterDataSecurity'), `${MAIN_URL}/data-security`],
        [t('landFooterAdPolicy'), `${MAIN_URL}/ad-policy`],
      ],
    },
  ]

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <Reveal className="footer-brand">
            <a href={`${MAIN_URL}/`} className="nav-brand">
              <BrandLogo height={72} />
            </a>
            <p>{t('landFooterDesc')}</p>
            <WhatsAppLink />
          </Reveal>
          {cols.map((c, i) => (
            <Reveal key={c.title} className="footer-col" delay={0.06 * (i + 1)}>
              <h4>{c.title}</h4>
              <ul>
                {c.links.map(([label, href]) => (
                  <li key={href}><a href={href}>{label}</a></li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>

        <div className="footer-bottom">
          <span>{t('landFooterCopyright').replace('{year}', String(new Date().getFullYear()))}</span>
          <span className="footer-status"><i />{lang === 'bn' ? 'ঢাকায় তৈরি' : 'Made in Dhaka'}</span>
        </div>
      </div>
    </footer>
  )
}
