import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { PostHogProvider } from "@/components/PostHogProvider";
import Script from "next/script";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "cyrillic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Verdicta — Shartnomani tushunib imzolang",
  description:
    "Shartnomangizdagi xavfli bandlarni O'zbekiston qonunlari va real hayotiy misollar asosida 30 soniyada tekshiring.",
  keywords: [
    "Verdicta",
    "shartnoma tekshirish",
    "yuridik tahlil",
    "AI",
    "O'zbekiston",
    "Fuqarolik Kodeksi",
    "ijara shartnomasi",
    "mehnat shartnomasi",
    "kredit shartnomasi",
  ],
  openGraph: {
    title: "Verdicta — Shartnomani tushunib imzolang",
    description:
      "Shartnomadagi xavfli bandlarni toping. Ularni O'zbekiston qonunlari va real hayotiy misollar bilan solishtiring.",
    type: "website",
    locale: "uz_UZ",
    siteName: "Verdicta",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Verdicta",
  },
};

export const viewport: Viewport = {
  themeColor: "#2f6152",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="uz" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-[var(--font-inter)]">
        <PostHogProvider>
          {children}
        </PostHogProvider>
        <Script id="register-sw" strategy="afterInteractive">
          {`
            if ('serviceWorker' in navigator) {
              window.addEventListener('load', function() {
                navigator.serviceWorker.register('/sw.js').then(
                  function(registration) {
                    console.log('ServiceWorker registration successful');
                  },
                  function(err) {
                    console.log('ServiceWorker registration failed: ', err);
                  }
                );
              });
            }
          `}
        </Script>
      </body>
    </html>
  );
}
