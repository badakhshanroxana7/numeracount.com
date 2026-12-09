import type { Metadata } from "next";
import Link from "next/link";
import Brand from "./components/brand";

export const metadata: Metadata = { title: "Page Not Found | NumeraCount" };

export default function NotFound() {
  return <>
    <header className="topbar container"><Brand/></header>
    <main id="main-content" tabIndex={-1} className="container accessibility-page">
      <h1>Page not found</h1>
      <p>This page is unavailable, or you may not have permission to view it. Check the address or return to your portal.</p>
      <nav className="privacy-links" aria-label="Page recovery"><Link href="/">Back to home</Link><Link href="/portal">Open your portal</Link><Link href="/accessibility">Accessibility help</Link></nav>
    </main>
  </>;
}
