'use client'
import { useLang } from '@/components/layout/LanguageContext'

/** Digits only, country code included. Set NEXT_PUBLIC_WHATSAPP_NUMBER to turn WhatsApp links on. */
export const WA_NUMBER = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '').replace(/\D/g, '')
export const waEnabled = WA_NUMBER.length >= 8

/** A "Chat on WhatsApp" button that opens a chat with a ready-typed first message. Renders nothing until a number is set. */
export function WhatsAppLink({ className = 'wa-btn' }: { className?: string }) {
  const { lang } = useLang()
  if (!waEnabled) return null
  const bn = lang === 'bn'
  const text = bn ? 'হ্যালো, আমি বাড়ি সামলাই সম্পর্কে জানতে চাই।' : 'Hello, I would like to know more about Bari Shamlai.'
  return (
    <a className={className} href={`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
      <svg width="18" height="18" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
        <path d="M16.04 3C9.4 3 4 8.4 4 15.03c0 2.12.55 4.19 1.6 6.01L4 29l8.13-1.57a12 12 0 0 0 3.9.65h.01C22.68 28.08 28 22.67 28 16.04 28 9.4 22.68 3 16.04 3Zm0 22.03h-.01a10 10 0 0 1-5.1-1.4l-.37-.22-3.77.73.77-3.67-.24-.38a9.98 9.98 0 0 1-1.53-5.3c0-5.52 4.5-10.02 10.05-10.02 5.53 0 10.02 4.5 10.02 10.03 0 5.53-4.5 10.03-10.02 10.03Zm5.5-7.5c-.3-.15-1.78-.88-2.06-.98-.28-.1-.48-.15-.68.15-.2.3-.78.98-.95 1.18-.18.2-.35.22-.65.08-.3-.15-1.28-.47-2.44-1.5-.9-.8-1.5-1.8-1.68-2.1-.18-.3-.02-.46.13-.6.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.68-1.64-.93-2.25-.24-.58-.5-.5-.68-.51h-.58c-.2 0-.53.08-.8.38-.28.3-1.05 1.03-1.05 2.5 0 1.48 1.08 2.9 1.23 3.1.15.2 2.12 3.23 5.13 4.53.72.3 1.28.5 1.71.64.72.23 1.37.2 1.89.12.58-.09 1.78-.73 2.03-1.43.25-.7.25-1.3.18-1.43-.08-.13-.28-.2-.58-.35Z" />
      </svg>
      {bn ? 'WhatsApp-এ চ্যাট করুন' : 'Chat on WhatsApp'}
    </a>
  )
}
