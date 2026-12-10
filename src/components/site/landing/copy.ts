/**
 * Landing-page copy that is not in lib/i18n.ts.
 * Shared strings (nav, features, steps, pricing, FAQ, CTA) still come from i18n via t().
 */
import type { Lang } from '@/lib/i18n'

type L<T> = Record<Lang, T>

export const HERO: L<{
  badgeTag: string; badge: string; lines: [string, boolean][]; cta: string; url: string
  toasts: { title: string; sub: string; amt?: string }[]
}> = {
  en: {
    badgeTag: 'New',
    badge: 'Water bills now split to the last poisha',
    lines: [['Manage every', false], ['flat, every floor,', false], ['every month.', true]],
    cta: 'Start free',
    url: 'app.barishamlai.com/dashboard',
    toasts: [
      { title: 'Rent marked paid', sub: 'Flat 6A · bKash', amt: '+৳18,500' },
      { title: 'Receipt emailed', sub: 'Flat 3C · PDF #2384' },
      { title: 'Water bill split', sub: '24 flats · ৳0 left over' },
    ],
  },
  bn: {
    badgeTag: 'নতুন',
    badge: 'পানির বিল এখন ভাগ হয় পয়সা পর্যন্ত নির্ভুল',
    lines: [['প্রতিটি ফ্ল্যাট, প্রতিটি তলা,', false], ['প্রতি মাস — সামলাই।', true]],
    cta: 'ফ্রিতে শুরু করুন',
    url: 'app.barishamlai.com/dashboard',
    toasts: [
      { title: 'ভাড়া জমা হয়েছে', sub: 'ফ্ল্যাট 6A · বিকাশ', amt: '+৳18,500' },
      { title: 'রসিদ ইমেইলে গেছে', sub: 'ফ্ল্যাট 3C · PDF #2384' },
      { title: 'পানির বিল ভাগ হয়েছে', sub: '২৪টি ফ্ল্যাট · এক পয়সাও বাকি নেই' },
    ],
  },
}

export const MARQUEE: L<{ label: string; items: string[] }> = {
  en: {
    label: 'Everything your building runs on — in one place',
    items: ['Rent', 'Service charge', 'Gas bills', 'Water bills', 'Garbage fees', 'Community security', 'Expenses', 'PDF receipts', 'Monthly reports', 'Messages', 'Floor map', 'Fund balances'],
  },
  bn: {
    label: 'ভবনের সব হিসাব — এক জায়গায়',
    items: ['ভাড়া', 'সার্ভিস চার্জ', 'গ্যাস বিল', 'পানির বিল', 'ময়লার বিল', 'কমিউনিটি সিকিউরিটি', 'খরচ', 'PDF রসিদ', 'মাসিক রিপোর্ট', 'মেসেজ', 'ফ্লোর ম্যাপ', 'ফান্ড ব্যালেন্স'],
  },
}

export const STATS: L<{ val: number; suf: string; lbl: string }[]> = {
  en: [
    { val: 500, suf: '+', lbl: 'Buildings using Bari Shamlai' },
    { val: 18, suf: 'h', lbl: 'Saved per manager, every month' },
    { val: 96, suf: '%', lbl: 'Of rent arrives on time' },
    { val: 5, suf: 'min', lbl: 'From sign-up to first bill' },
  ],
  bn: [
    { val: 500, suf: '+', lbl: 'ভবন বাড়ি সামলাই ব্যবহার করছে' },
    { val: 18, suf: 'ঘ.', lbl: 'প্রতি মাসে সময় বাঁচে' },
    { val: 96, suf: '%', lbl: 'ভাড়া সময়মতো আসে' },
    { val: 5, suf: 'মি.', lbl: 'সাইন আপ থেকে প্রথম বিল' },
  ],
}

export const COMPARE: L<{ lead: string; oldLabel: string; newLabel: string; fixes: [string, string][] }> = {
  en: {
    lead: 'Six headaches every building manager knows — and what replaces them.',
    oldLabel: 'The old way',
    newLabel: 'With Bari Shamlai',
    fixes: [
      ["A ledger that can't tear", 'Every bill and payment is recorded with a date and an amount. Nothing smudges, nothing gets lost.'],
      ['Notices with a record', 'Message one flat or the whole building — and keep the full history.'],
      ['Bills that calculate themselves', 'Rent, service charge, gas and water — worked out for every flat, every month.'],
      ['A receipt for every taka', 'A PDF receipt is issued the moment a payment is marked paid.'],
      ['Readings in, exact shares out', "Enter each meter reading once. Every flat's share is calculated for you."],
      ['The whole building on one screen', 'Who has paid, who owes, and what is left in each fund — live.'],
    ],
  },
  bn: {
    lead: 'প্রতিটি বাড়িওয়ালার চেনা ছয়টা ঝামেলা — আর তার সমাধান।',
    oldLabel: 'আগের পদ্ধতি',
    newLabel: 'বাড়ি সামলাই দিয়ে',
    fixes: [
      ['যে খাতা ছেঁড়ে না', 'প্রতিটি বিল আর পেমেন্ট তারিখ ও টাকার অঙ্কসহ রেকর্ড থাকে। কিছু মুছে যায় না, হারায়ও না।'],
      ['রেকর্ডসহ নোটিশ', 'একটা ফ্ল্যাটে বা পুরো ভবনে নোটিশ পাঠান — সব ইতিহাস থেকে যায়।'],
      ['নিজে নিজেই হিসাব', 'ভাড়া, সার্ভিস চার্জ, গ্যাস, পানি — প্রতি মাসে প্রতিটি ফ্ল্যাটের হিসাব নিজেই হয়ে যায়।'],
      ['প্রতি টাকার রসিদ', 'পেমেন্ট পেইড করলেই PDF রসিদ তৈরি হয়ে যায়।'],
      ['রিডিং দিন, ভাগ পান', 'প্রতিটি মিটার রিডিং একবার দিন — প্রতিটি ফ্ল্যাটের ভাগ আপনাআপনি বের হয়ে যায়।'],
      ['পুরো ভবন এক স্ক্রিনে', 'কে দিয়েছেন, কে বাকি, কোন ফান্ডে কত আছে — সব সাথে সাথে।'],
    ],
  },
}

export const FEATURES: L<{
  lead: string; tags: string[]
  legend: [string, string, string]; splitTitle: string; splitCheck: string; genBills: string
  annMsg: string; annMsg2: string; annSeen: string; reportKpis: [string, string, string]
}> = {
  en: {
    lead: 'Built for the way buildings in Bangladesh actually run — in taka, in Bangla, meter readings and all.',
    tags: ['Floor map', 'Utilities', 'Billing', 'Receipts', 'Notices', 'Reports'],
    legend: ['Paid', 'Due', 'Vacant'],
    splitTitle: 'Gas bill · October',
    splitCheck: 'Splits exactly — ৳0 left over',
    genBills: 'Generate 24 bills',
    annMsg: 'Water tank cleaning tomorrow, 10am–12pm. Please store water in advance.',
    annMsg2: 'Lift maintenance on Friday from 9am.',
    annSeen: 'Seen by 18 of 22 flats',
    reportKpis: ['Collected', 'Expenses', 'Net'],
  },
  bn: {
    lead: 'বাংলাদেশের ভবন যেভাবে চলে, ঠিক সেভাবেই তৈরি — টাকায়, বাংলায়, মিটার রিডিংসহ।',
    tags: ['ফ্লোর ম্যাপ', 'ইউটিলিটি', 'বিলিং', 'রসিদ', 'নোটিশ', 'রিপোর্ট'],
    legend: ['পরিশোধিত', 'বকেয়া', 'খালি'],
    splitTitle: 'গ্যাস বিল · অক্টোবর',
    splitCheck: 'নির্ভুল ভাগ — ৳০ বাকি',
    genBills: '২৪টি বিল তৈরি করুন',
    annMsg: 'আগামীকাল সকাল ১০টা থেকে ১২টা পানির ট্যাংক পরিষ্কার হবে। আগে থেকে পানি ধরে রাখুন।',
    annMsg2: 'শুক্রবার সকাল ৯টা থেকে লিফটের কাজ চলবে।',
    annSeen: '২২টির মধ্যে ১৮টি ফ্ল্যাট দেখেছে',
    reportKpis: ['আদায়', 'খরচ', 'নিট'],
  },
}

export const STEPS: L<{ lead: string; chips: string[][] }> = {
  en: {
    lead: 'No training, no consultants. If you can use WhatsApp, you can run your building here.',
    chips: [['Flats & floors', 'Rent & charges', 'Opening balances'], ['Owners', 'Tenants', 'Separate logins'], ['Monthly bills', 'Receipts', 'Reports']],
  },
  bn: {
    lead: 'কোনো ট্রেনিং লাগবে না। WhatsApp চালাতে পারলে এখানেও পুরো ভবন চালাতে পারবেন।',
    chips: [['ফ্ল্যাট ও তলা', 'ভাড়া ও চার্জ', 'শুরুর ব্যালেন্স'], ['মালিক', 'ভাড়াটে', 'আলাদা লগইন'], ['মাসিক বিল', 'রসিদ', 'রিপোর্ট']],
  },
}

type Status = 'paid' | 'due' | 'pending'
type RolePanel = {
  tab: string; desc: string; title: string; sub: string; chip: string
  kpis: { k: string; v: string; tone?: 'pos' | 'neg' }[]
  rows: { n: string; a: string; s: Status }[]
}
export const ROLES: L<{ eyebrow: string; title: string; lead: string; status: Record<Status, string>; panels: RolePanel[] }> = {
  en: {
    eyebrow: 'One building, three views',
    title: 'Everyone sees exactly what they should.',
    lead: 'Admins run the building. Owners and tenants get their own login — and only ever see their own flat.',
    status: { paid: 'Paid', due: 'Overdue', pending: 'Pending' },
    panels: [
      {
        tab: 'Admin', desc: 'Every flat, every fund, every taka.', title: 'Octova Tower · December', sub: '36 flats · 35 occupied', chip: 'Admin view',
        kpis: [{ k: 'Collected', v: '৳4,82,500', tone: 'pos' }, { k: 'Outstanding', v: '৳38,200', tone: 'neg' }, { k: 'Service fund', v: '৳1,12,000' }],
        rows: [
          { n: 'Flat 2A · Rent', a: '৳18,500', s: 'paid' },
          { n: 'Flat 3C · Service charge', a: '৳2,500', s: 'pending' },
          { n: 'Flat 5B · Gas', a: '৳1,840', s: 'due' },
          { n: 'Flat 6A · Rent', a: '৳22,000', s: 'paid' },
        ],
      },
      {
        tab: 'Owner', desc: 'Your flats, your income, your tenants.', title: 'My flats · Uttara', sub: '3 flats · all occupied', chip: 'Owner view',
        kpis: [{ k: 'Rent this month', v: '৳58,500', tone: 'pos' }, { k: 'Outstanding', v: '৳0' }, { k: 'Year to date', v: '৳6,42,000' }],
        rows: [
          { n: 'Flat 4A · Rent', a: '৳19,500', s: 'paid' },
          { n: 'Flat 4B · Rent', a: '৳19,500', s: 'paid' },
          { n: 'Flat 7C · Rent', a: '৳19,500', s: 'pending' },
        ],
      },
      {
        tab: 'Tenant', desc: 'Your bills, your receipts — nothing else.', title: 'Flat 4B · December', sub: 'Due by 10 December', chip: 'Tenant view',
        kpis: [{ k: 'This month', v: '৳22,612' }, { k: 'Paid', v: '৳20,112', tone: 'pos' }, { k: 'Due', v: '৳2,500', tone: 'neg' }],
        rows: [
          { n: 'Rent', a: '৳18,000', s: 'paid' },
          { n: 'Service charge', a: '৳1,500', s: 'paid' },
          { n: 'Gas · 28 m³', a: '৳612', s: 'paid' },
          { n: 'Water', a: '৳2,500', s: 'pending' },
        ],
      },
    ],
  },
  bn: {
    eyebrow: 'এক ভবন, তিন রকম দৃশ্য',
    title: 'যার যা দেখার, সে শুধু তাই দেখে।',
    lead: 'অ্যাডমিন পুরো ভবন চালান। মালিক ও ভাড়াটে নিজের লগইনে শুধু নিজের ফ্ল্যাট দেখেন।',
    status: { paid: 'পরিশোধিত', due: 'বকেয়া', pending: 'বাকি' },
    panels: [
      {
        tab: 'অ্যাডমিন', desc: 'সব ফ্ল্যাট, সব ফান্ড, সব টাকা।', title: 'অক্টোভা টাওয়ার · ডিসেম্বর', sub: '৩৬টি ফ্ল্যাট · ৩৫টিতে বাসিন্দা', chip: 'অ্যাডমিন',
        kpis: [{ k: 'আদায়', v: '৳4,82,500', tone: 'pos' }, { k: 'বকেয়া', v: '৳38,200', tone: 'neg' }, { k: 'সার্ভিস ফান্ড', v: '৳1,12,000' }],
        rows: [
          { n: 'ফ্ল্যাট 2A · ভাড়া', a: '৳18,500', s: 'paid' },
          { n: 'ফ্ল্যাট 3C · সার্ভিস চার্জ', a: '৳2,500', s: 'pending' },
          { n: 'ফ্ল্যাট 5B · গ্যাস', a: '৳1,840', s: 'due' },
          { n: 'ফ্ল্যাট 6A · ভাড়া', a: '৳22,000', s: 'paid' },
        ],
      },
      {
        tab: 'মালিক', desc: 'আপনার ফ্ল্যাট, আয় আর ভাড়াটে।', title: 'আমার ফ্ল্যাট · উত্তরা', sub: '৩টি ফ্ল্যাট · সবগুলোতে ভাড়াটে আছে', chip: 'মালিক',
        kpis: [{ k: 'এই মাসের ভাড়া', v: '৳58,500', tone: 'pos' }, { k: 'বকেয়া', v: '৳0' }, { k: 'এ বছর মোট', v: '৳6,42,000' }],
        rows: [
          { n: 'ফ্ল্যাট 4A · ভাড়া', a: '৳19,500', s: 'paid' },
          { n: 'ফ্ল্যাট 4B · ভাড়া', a: '৳19,500', s: 'paid' },
          { n: 'ফ্ল্যাট 7C · ভাড়া', a: '৳19,500', s: 'pending' },
        ],
      },
      {
        tab: 'ভাড়াটে', desc: 'নিজের বিল আর রসিদ — এর বাইরে কিছু না।', title: 'ফ্ল্যাট 4B · ডিসেম্বর', sub: '১০ ডিসেম্বরের মধ্যে দিতে হবে', chip: 'ভাড়াটে',
        kpis: [{ k: 'এই মাসে', v: '৳22,612' }, { k: 'দেওয়া হয়েছে', v: '৳20,112', tone: 'pos' }, { k: 'বাকি', v: '৳2,500', tone: 'neg' }],
        rows: [
          { n: 'ভাড়া', a: '৳18,000', s: 'paid' },
          { n: 'সার্ভিস চার্জ', a: '৳1,500', s: 'paid' },
          { n: 'গ্যাস · ২৮ ঘনমিটার', a: '৳612', s: 'paid' },
          { n: 'পানি', a: '৳2,500', s: 'pending' },
        ],
      },
    ],
  },
}

export const PRICING: L<{ units: string[]; free: string; forever: string; ctaFree: string; ctaPaid: string }> = {
  en: {
    units: ['Up to 5 units', 'Up to 10 units', 'Up to 20 units', 'Up to 30 units', '30+ units, unlimited'],
    free: 'Free', forever: 'forever', ctaFree: 'Start free', ctaPaid: 'Choose',
  },
  bn: {
    units: ['সর্বোচ্চ ৫টি ফ্ল্যাট', 'সর্বোচ্চ ১০টি ফ্ল্যাট', 'সর্বোচ্চ ২০টি ফ্ল্যাট', 'সর্বোচ্চ ৩০টি ফ্ল্যাট', '৩০+ ফ্ল্যাট, সীমাহীন'],
    free: 'ফ্রি', forever: 'সবসময়', ctaFree: 'ফ্রিতে শুরু করুন', ctaPaid: 'বেছে নিন',
  },
}

export const TESTIMONIAL_NAMES: L<string[]> = {
  en: ['Rafiqul Islam', 'Farida Sultana', 'Arif Hossain'],
  bn: ['রফিকুল ইসলাম', 'ফরিদা সুলতানা', 'আরিফ হোসেন'],
}
