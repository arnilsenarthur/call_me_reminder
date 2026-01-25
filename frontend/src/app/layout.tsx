/* Next.js root layout: fonts, global styles, i18n provider, and theme bootstrap. */

import type { Metadata } from "next";
import localFont from "next/font/local";
import { Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeCornerToggle } from "./ui";
import { I18nProvider } from "@/languages/i18n";

const inter = localFont({
  src: "./fonts/inter.ttf",
  variable: "--font-sans",
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Call Me Reminder",
  description: "Schedule reminders and trigger call workflows.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Sets the initial theme before React mounts to avoid a flash. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              '(function(){try{var d=document.documentElement;var k="cmr_theme";var t=localStorage.getItem(k);if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}d.dataset.theme=t;d.style.colorScheme=t;d.style.backgroundColor=(t==="dark")?"#0b0f14":"#f8fafc"}catch(e){}})();',
          }}
        />
      </head>
      <body className={`${inter.variable} ${geistMono.variable} antialiased`}>
        <I18nProvider>
          <ThemeCornerToggle />
          <div className="ui-content">{children}</div>
        </I18nProvider>
      </body>
    </html>
  );
}
