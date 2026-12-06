import { redirect } from 'next/navigation'

/** The receipts list was removed: payments are taken and seen on the Bills page. Single receipts stay at /dashboard/payments/[id]. */
export default function PaymentsPage() {
  redirect('/dashboard/receivables')
}
