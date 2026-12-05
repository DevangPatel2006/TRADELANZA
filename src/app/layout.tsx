import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "TraderLanza | AI Trading Intelligence Terminal",
  description:
    "Institutional-grade Crypto & Gold AI trading intelligence, real-time news analysis, technical structure, and quantitative historical validation.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#090b0f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090B0F] text-[#E6EBF2] font-sans antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
