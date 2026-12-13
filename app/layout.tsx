import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WOW@UTN 2026",
  description: "Join the WOW@UTN 2026 questions and see live responses.",
  icons: {
    icon: "/utn-icon.png",
    shortcut: "/utn-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
