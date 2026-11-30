import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

const pages = [
  { href: "/", label: "Home" },
  { href: "/login", label: "Login" },
  { href: "/chat", label: "Chat" },
  { href: "/report", label: "Report" },
  { href: "/controls", label: "Controls" },
];

export default function RootLayout({ children }: { children: ReactNode }) {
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
