import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F7F7F5",
};

export const metadata: Metadata = {
  title: "Teanbris Studio — Dual-Track Call Recorder",
  description:
    "Lightweight browser-based 2-speaker call recorder capturing untouched Linear PCM WAV files directly on device.",
  openGraph: {
    title: "Teanbris Studio — Dual-Track Call Recorder",
    description:
      "Join a live 2-speaker recording session directly in Google Chrome. Uncompressed Linear PCM WAV capture with zero cloud audio upload.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-canvas text-ink selection:bg-ink selection:text-white">
        {children}
      </body>
    </html>
  );
}
