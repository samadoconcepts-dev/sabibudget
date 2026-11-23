import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../src/index.css";
import Providers from "./providers";

export const metadata: Metadata = {
  title: "SabiBudget — Your money deserves a plan",
  description: "Track spending, set goals, save and grow with SabiBudget.",
  icons: {
    icon: "/resources/sabibudget-icon.png",
    apple: "/resources/sabibudget-icon.png",
  },
  openGraph: {
    title: "SabiBudget — Your money deserves a plan",
    description: "Track spending, set goals, save and grow with SabiBudget.",
    images: ["/resources/sabibudget-hero.png"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
