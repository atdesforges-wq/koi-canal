import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/dela-gothic-one/latin-400.css";
import "@fontsource-variable/hanken-grotesk/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Koi Canal",
  description: "Swim the garden canals, eat every grain of rice, and stay ahead of four snapping turtles.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#cdd5bd",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
