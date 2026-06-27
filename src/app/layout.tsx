import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MeetPilot",
  description: "AI agent that plans, books, and gets you there.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
