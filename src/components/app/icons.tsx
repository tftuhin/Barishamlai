/** Line icon set for the app (1.6px stroke, 24 grid). */
import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement> & { size?: number }
const mk = (d: React.ReactNode) =>
  function Icon({ size = 16, ...p }: P) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
        {d}
      </svg>
    )
  }

export const Ic = {
  Home: mk(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-6h4v6" /></>),
  Gauge: mk(<><path d="M12 14l4-4" /><path d="M3.5 18a9 9 0 1 1 17 0" /><circle cx="12" cy="14" r="1.2" /></>),
  Calendar: mk(<><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>),
  CalendarCheck: mk(<><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4" /></>),
  Receipt: mk(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>),
  Inbox: mk(<><path d="M3 13l3-8h12l3 8v6H3z" /><path d="M3 13h5l1 2h6l1-2h5" /></>),
  Wallet: mk(<><path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z" /><path d="M4 7l11-3v3" /><circle cx="16" cy="13.5" r="1" /></>),
  Coins: mk(<><ellipse cx="9" cy="7" rx="5" ry="2.5" /><path d="M4 7v5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V7" /><path d="M10 17c.8 1 2.8 1.8 5 1.8 2.8 0 5-1.1 5-2.5v-5c0-1.4-2.2-2.5-5-2.5" /></>),
  Out: mk(<><path d="M12 19V5" /><path d="m6 11 6-6 6 6" /></>),
  In: mk(<><path d="M12 5v14" /><path d="m6 13 6 6 6-6" /></>),
  Chart: mk(<><path d="M4 20V4" /><path d="M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>),
  Doc: mk(<><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>),
  Building: mk(<><path d="M4 21V5l8-2v18M12 7h8v14" /><path d="M7 8h2M7 12h2M7 16h2M15 11h2M15 15h2" /><path d="M2 21h20" /></>),
  Grid: mk(<><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>),
  Users: mk(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.3-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.2 2.5 3.5 5.2" /></>),
  Megaphone: mk(<><path d="M4 10v4h3l8 5V5L7 10z" /><path d="M18 9a3 3 0 0 1 0 6" /></>),
  Settings: mk(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  User: mk(<><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5" /></>),
  Search: mk(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>),
  Plus: mk(<path d="M12 5v14M5 12h14" />),
  Check: mk(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  X: mk(<path d="M6 6l12 12M18 6 6 18" />),
  Chevron: mk(<path d="m9 6 6 6-6 6" />),
  ChevronDown: mk(<path d="m6 9 6 6 6-6" />),
  Arrow: mk(<><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>),
  ArrowUpRight: mk(<path d="M7 17 17 7M8 7h9v9" />),
  Alert: mk(<><path d="M12 4 2.5 20h19z" /><path d="M12 10v4M12 17h.01" /></>),
  Info: mk(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>),
  Clock: mk(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  Lock: mk(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
  Unlock: mk(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>),
  Undo: mk(<><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-4" /></>),
  Trash: mk(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>),
  Edit: mk(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></>),
  Print: mk(<><path d="M7 9V3h10v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>),
  Download: mk(<><path d="M12 4v11" /><path d="m7 10 5 5 5-5" /><path d="M4 20h16" /></>),
  Sun: mk(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>),
  Moon: mk(<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />),
  Logout: mk(<><path d="M15 4h4v16h-4" /><path d="M10 8l-4 4 4 4M6 12h10" /></>),
  Menu: mk(<path d="M4 7h16M4 12h16M4 17h16" />),
  Drop: mk(<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />),
  Flame: mk(<path d="M12 21c-4 0-7-2.7-7-6.5C5 10 9 8 9 3c3 1.5 4 4 4 6 1-1 1.5-2 1.5-3 2.5 2 4.5 5 4.5 8.5 0 3.8-3 6.5-7 6.5z" />),
  Shield: mk(<path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z" />),
  Key: mk(<><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M14 9l2 2" /></>),
  Transfer: mk(<><path d="M4 8h14l-4-4" /><path d="M20 16H6l4 4" /></>),
  Spark: mk(<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />),
  Mail: mk(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>),
  Phone: mk(<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />),
  Dots: mk(<><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>),
}
