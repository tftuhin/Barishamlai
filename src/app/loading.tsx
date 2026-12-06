import { LogoLoader } from '@/components/ui/LogoLoader'

/** Shown while any public page (home, blog, login, …) loads. The dashboard has its own skeleton. */
export default function Loading() {
  return <LogoLoader variant="page" />
}
