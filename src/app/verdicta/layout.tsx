import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Verdicta | Shartnomani tushunib imzolang",
  description: "Shartnomangizdagi xavfli bandlarni O'zbekiston qonunlari va real hayotiy misollar asosida tekshiring.",
  openGraph: {
    title: "Verdicta — Shartnomani tushunib imzolang",
    description: "Shartnomadagi xavfli bandlarni toping. Ularni O'zbekiston qonunlari va real hayotiy misollar bilan solishtiring.",
    type: "website",
    locale: "uz_UZ",
    siteName: "Verdicta",
  },
};

export default function VerdictaLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
