import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Moje finance",
  description: "měsíční plán a výdaje",
  applicationName: "Moje finance",
  manifest: "/moje-finance/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Moje finance",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/moje-finance/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/moje-finance/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/moje-finance/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#f2f2f7",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs">
      <body className="antialiased">{children}</body>
    </html>
  );
}
