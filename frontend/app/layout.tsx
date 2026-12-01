import React from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import { AuthProvider } from "@/lib/backend-auth-context";
import { BackendHealthCheck } from "@/components/BackendHealthCheck";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DraftUp",
  description: "Upwork feed watcher & LLM draft assistant by Musa Chowdhury",
  authors: [{ name: "Musa Chowdhury", url: "https://github.com/MusaChowdhury" }],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <AuthProvider>
          <BackendHealthCheck />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
