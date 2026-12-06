import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'বাড়ি সামলাই — Bari Shamlai',
    short_name: 'বাড়ি সামলাই',
    description: 'Building finance and management: bills, dues, expenses and receipts in one place.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#F8FFFE',
    theme_color: '#085041',
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
