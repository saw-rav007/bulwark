import { headers } from "next/headers";
import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const pages = [
  { href: "/", label: "Home" },
  { href: "/login", label: "Login" },
  { href: "/chat", label: "Chat" },
  { href: "/report", label: "Report" },
  { href: "/controls", label: "Controls" },
];

export const metadata: Metadata = {
  title: {
    default: "Bulwark: AI assistant attacked before and after hardening",
    template: "%s | Bulwark",
  },
  description:
    "Concept build by Shipwright Labs: a support assistant attacked by an automated OWASP LLM Top 10 (2026) suite, before and after hardening.",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Reading request headers makes every page render per request, so Next can stamp the
  // per-request CSP nonce (set in src/proxy.ts) on its scripts. Static pages could not carry one.
  await headers();
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <a
          href="#main-content"
          className="skip-link sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-2 focus:z-10 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-slate-900"
        >
          Skip to main content
        </a>
        <header className="border-b border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
          <nav
            className="page-container flex flex-wrap items-center gap-x-8 py-2"
            aria-label="Main navigation"
          >
            <span className="font-semibold tracking-tight">Bulwark</span>
            <ul className="flex flex-wrap gap-x-4 text-sm">
              {pages.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    className="text-link inline-flex min-h-11 items-center"
                    href={href}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <div id="main-content" tabIndex={-1} className="flow-root min-w-0 grow">
          {children}
        </div>
        <footer className="border-t border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
          <p className="page-container py-5 text-sm text-slate-600 dark:text-slate-300">
            Concept build by Shipwright Labs. Kestrel Cloud and Harbor Help are
            fictional. All data is synthetic.
          </p>
        </footer>
      </body>
    </html>
  );
}
