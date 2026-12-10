import { LandingPage } from './LandingPage'

// Static on purpose: served from the CDN with no server work. Signed-in visitors are sent to
// /dashboard by the middleware, so this page no longer needs to read the session.
export default function Home() {
  return <LandingPage />
}
