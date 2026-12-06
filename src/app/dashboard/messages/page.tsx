import { redirect } from 'next/navigation'

/** Messages became Notices in the v2 app. */
export default function MessagesPage() {
  redirect('/dashboard/notices')
}
