import { LegalPage, H2, P, Li } from '@/components/site/PageParts'

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="January 1, 2025">
          <P>Bari Shamlai (&quot;we&quot;, &quot;us&quot;, &quot;our&quot;) is committed to protecting your personal information. This Privacy Policy explains how we collect, use, and safeguard data when you use our platform.</P>

          <H2>1. Information We Collect</H2>
          <P>We collect information you provide directly, including:</P>
          <ul>
            <Li>Account information (name, email address, phone number, password)</Li>
            <Li>Building and property details you enter into the platform</Li>
            <Li>Tenant and owner information you add to your buildings</Li>
            <Li>Payment and billing records</Li>
            <Li>Messages sent through the platform</Li>
          </ul>
          <P>We also collect usage data automatically — pages visited, browser type, IP address, and device information.</P>

          <H2>2. How We Use Your Information</H2>
          <ul>
            <Li>Provide and maintain the Service</Li>
            <Li>Send transactional emails (bills, receipts, invitations, password resets)</Li>
            <Li>Respond to your support requests</Li>
            <Li>Improve the platform based on usage patterns</Li>
            <Li>Comply with legal obligations</Li>
          </ul>
          <P>We do not sell your personal data to third parties.</P>

          <H2>3. Data Sharing</H2>
          <P>We share data only with service providers who help us operate the platform (Supabase for database hosting, Brevo for email delivery). These providers are contractually obligated to keep your data confidential.</P>

          <H2>4. Data Retention</H2>
          <P>We retain your data for as long as your account is active. If you delete your account, we will delete or anonymize your personal data within 30 days, except where retention is required by law.</P>

          <H2>5. Security</H2>
          <P>We use industry-standard measures including encrypted connections (TLS), encrypted storage, and restricted access controls. See our Data Security page for full details.</P>

          <H2>6. Your Rights</H2>
          <P>You have the right to access, correct, or delete your personal data. Contact us at support@barishamlai.app and we will respond within 30 days.</P>

          <H2>7. Cookies</H2>
          <P>We use only essential cookies required for authentication and session management. We do not use advertising or third-party tracking cookies.</P>

          <H2>8. Children&apos;s Privacy</H2>
          <P>The Service is not directed to children under 18. We do not knowingly collect personal information from children.</P>

          <H2>9. Changes to This Policy</H2>
          <P>We may update this Privacy Policy periodically. We will notify you of significant changes via email or an in-app notice.</P>

          <H2>10. Contact</H2>
          <P>For privacy-related questions, contact us at support@barishamlai.app.</P>
    </LegalPage>
  )
}
