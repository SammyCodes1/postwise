import Link from "next/link";
import { ThemeToggle } from "./theme";
import { ButtonLink, Logo } from "./ui";

export function SiteHeader({ pricingLabel = "Pricing" }: { pricingLabel?: string } = {}) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
        <Link href="/" aria-label="Postwise home">
          <Logo />
        </Link>
        <nav aria-label="Site" className="flex items-center gap-1.5 text-sm">
          <Link href="/#how" className="hidden rounded-lg px-3 py-2 font-medium text-ink-2 hover:text-ink sm:block">
            How it works
          </Link>
          <Link href="/#pricing" className="hidden rounded-lg px-3 py-2 font-medium text-ink-2 hover:text-ink sm:block">
            {pricingLabel}
          </Link>
          <ThemeToggle compact />
          <ButtonLink href="/login" variant="ghost">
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
    <footer className="mt-auto border-t border-line bg-card/50">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm text-muted">
        <p>© {new Date().getFullYear()} Postwise. Not affiliated with or endorsed by LinkedIn.</p>
        <nav aria-label="Footer" className="flex gap-4">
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
