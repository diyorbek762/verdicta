import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Verdicta | Shartnomani tushunib imzolang",
  description: "Shartnomangizdagi xavfli bandlarni O'zbekiston qonunlari asosida tekshiring.",
};

export default function VerdictaLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}