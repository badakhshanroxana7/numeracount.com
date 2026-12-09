import type { Metadata } from "next";
import Link from "next/link";
import Brand from "../components/brand";

export const metadata: Metadata = {
  title: "Accessibility Help | NumeraCount",
  description: "Contact NumeraCount for help accessing website information or using the client portal.",
};

export default function AccessibilityPage() {
  return <>
    <header className="topbar container"><Brand/><Link className="text-link" href="/">Back to home</Link></header>
    <main id="main-content" tabIndex={-1} className="container accessibility-page">
      <span className="section-kicker">WEBSITE ASSISTANCE</span>
      <h1>Accessibility help</h1>
      <p>We want people with disabilities to be able to learn about NumeraCount and use our website and client portal. If you encounter a barrier, please contact us so we can help you access the information or service you need.</p>
      <h2>Tell us what you need</h2>
      <p>Email <a href="mailto:info@numeracount.com?subject=Website%20accessibility%20help">info@numeracount.com</a> with the page address, a description of the difficulty, and your preferred way to receive the information. If relevant, you may include the browser or assistive technology you use.</p>
      <p>Please do not include passwords, Social Security numbers, tax records, or other sensitive documents in an accessibility-help email. We can discuss an appropriate way to exchange any information needed for your request.</p>
      <h2>Using this website</h2>
      <p>The website includes a skip-to-content link, keyboard focus indicators, labeled sign-in fields, and password-manager support. You can use your browser’s zoom and text-size controls.</p>
      <h2>Continuing improvements</h2>
      <p>We use accessibility checks and reported issues to guide improvements. Automated checks alone cannot establish accessibility for every person, device, or assistive technology. This page is a way to request assistance and report barriers; it is not a certification of compliance.</p>
      <nav className="privacy-links" aria-label="Website information"><Link href="/">Return to NumeraCount</Link><Link href="/terms">Terms of Service</Link><Link href="/privacy">Privacy notice</Link><Link href="/cookies">Cookie notice</Link></nav>
    </main>
  </>;
}
