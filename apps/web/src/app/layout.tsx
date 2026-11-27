import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PyStudio — Persistent Cloud Python IDE",
  description:
    "Write, run, and visualize Python 3.12 in your browser with persistent per-project .venv libraries, live streaming output, interactive terminal, and instant sandboxes.",
  openGraph: {
    title: "PyStudio — Persistent Cloud Python IDE",
    description:
      "Install Python libraries once, keep them in your project .venv forever, and execute with live plots and WebSocket terminal.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PyStudio — Persistent Cloud Python IDE",
    description:
      "Browser-based Python 3.12 IDE with persistent .venv environments and Matplotlib/Pandas previews.",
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
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="studio-aura min-h-screen bg-[#090D16] text-slate-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-100">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

