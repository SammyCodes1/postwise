import Link from "next/link";
import { ButtonLink, Logo } from "./ui";

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-paper/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/">
          <Logo />
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/#how" className="hidden px-3 py-2 text-ink-2 hover:text-ink sm:block">
            How it works
          </Link>
          <Link href="/#pricing" className="hidden px-3 py-2 text-ink-2 hover:text-ink sm:block">
            Pricing
          </Link>
          <ButtonLink href="/login" variant="secondary">
            Log in
          </ButtonLink>
          <ButtonLink href="/login">Get started</ButtonLink>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm text-muted">
        <p>© {new Date().getFullYear()} Postwise. Not affiliated with or endorsed by LinkedIn.</p>
        <nav className="flex gap-4">
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-ink">
            Terms
          </Link>
          <a href="https://github.com/SammyCodes1/postwise" className="hover:text-ink">
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
