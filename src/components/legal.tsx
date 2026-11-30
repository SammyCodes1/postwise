import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./site";
import { Notice } from "./ui";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-semibold text-slate-900">{title}</h1>
        <div className="mt-4">
          <Notice kind="warning">Draft template. Have it reviewed by a lawyer (NDPA 2023 / GAID 2025, GDPR if serving EU/UK users) before launch.</Notice>
        </div>
        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
