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
    "Concept build by Shipwright Labs: a support assistant attacked by an automated OWASP LLM Top 10 suite, before and after hardening.",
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
      <body>
        <header>
          <nav aria-label="Main navigation">
            <ul className="flex flex-wrap gap-4">
              {pages.map(({ href, label }) => (
                <li key={href}>
                  <Link className="underline" href={href}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        {children}
        <footer>
          <p>
            Concept build by Shipwright Labs. Kestrel Cloud and Harbor Help are
            fictional. All data is synthetic.
          </p>
        </footer>
      </body>
    </html>
  );
}
