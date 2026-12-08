import type { Metadata } from "next";
import { DM_Sans, Manrope } from "next/font/google";
import "./globals.css";

const dmSans = DM_Sans({ subsets: ["latin"], display: "swap", variable: "--font-dm-sans" });
const manrope = Manrope({ subsets: ["latin"], display: "swap", variable: "--font-manrope" });

export const metadata: Metadata = {
  title: "Numeracount | Bookkeeping Services",
  icons: { icon: "/icon.svg" },
  description: "Bookkeeping, reconciliations, monthly reporting, catch-up and cleanup, payroll support, and business financial guidance. Contact Numeracount at info@numeracount.com.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${dmSans.variable} ${manrope.variable}`}><body><a className="skip-link" href="#main-content">Skip to main content</a>{children}</body></html>;
}
