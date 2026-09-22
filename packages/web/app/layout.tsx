import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VibeCoder AI",
  description: "Chat with your autonomous coding agent.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-surface text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
