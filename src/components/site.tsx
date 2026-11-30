import Link from "next/link";
import { ButtonLink, Logo } from "./ui";

export function SiteHeader() {
  return (
    <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/">
          <Logo />
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/#how" className="hidden px-3 py-2 text-slate-600 hover:text-slate-900 sm:block">
            How it works
          </Link>
          <Link href="/#pricing" className="hidden px-3 py-2 text-slate-600 hover:text-slate-900 sm:block">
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
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm text-slate-500">
        <p>© {new Date().getFullYear()} Postwise. Not affiliated with or endorsed by LinkedIn.</p>
        <nav className="flex gap-4">
          <Link href="/privacy" className="hover:text-slate-900">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-slate-900">
            Terms
          </Link>
          <a href="https://github.com/SammyCodes1/postwise" className="hover:text-slate-900">
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
