import type { Metadata } from "next";
import { Fraunces, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/toast";
import "./globals.css";

const display = Fraunces({ variable: "--font-display-serif", subsets: ["latin"], axes: ["opsz"] });
const body = Instrument_Sans({ variable: "--font-body", subsets: ["latin"] });
const code = JetBrains_Mono({ variable: "--font-code", subsets: ["latin"], weight: ["400", "500"] });

/** Applies the saved theme before first paint so there's no flash. No saved choice = follow the system. */
const themeScript = `try{var t=localStorage.getItem("pw-theme");if(t==="dark"||t==="light")document.documentElement.classList.add(t)}catch(e){}`;

export const metadata: Metadata = {
  title: { default: "Postwise: fact-checked LinkedIn posts in your voice", template: "%s · Postwise" },
  description:
    "Postwise drafts LinkedIn posts in your voice, fact-checks every claim against your own sources, and publishes only what you approve. Official LinkedIn sign-in only.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${body.variable} ${code.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col bg-paper text-ink">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
