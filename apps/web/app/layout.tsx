import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "+Vantage — Market Intelligence",
    template: "%s · +Vantage",
  },
  description:
    "DOMAIN — Directional Outlook & Macro Alpha Intelligence. A market radar powered by AI and professionals. Built for operators, not beginners.",
  keywords: [
    "trading",
    "market intelligence",
    "alpha",
    "domain",
    "addvantage",
    "macro",
  ],
  openGraph: {
    title: "+Vantage — Market Intelligence",
    description:
      "Alpha Intelligence for global markets. No community. No chat. Operator eyes only.",
    type: "website",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#0A0A0A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        {/* Linked from the head (not @import in globals.css) so fonts start downloading with the page, not after the CSS. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400;9..144,500;9..144,600;9..144,700;9..144,900&family=Inter:wght@300;400;500;600;700;800;900&family=Geist:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&family=Intel+One+Mono:wght@300;400;500;600;700&display=swap" />
      </head>
      <body className="grain min-h-screen bg-black text-white antialiased">
        {children}
      </body>
    </html>
  );
}
