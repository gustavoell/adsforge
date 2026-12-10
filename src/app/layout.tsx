import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppToaster } from "@/components/app-toaster";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  // "AdsForge | Fila de Processamento": each page only provides the screen name
  title: { default: "AdsForge", template: "AdsForge | %s" },
  description: "Criação em massa de campanhas Meta Ads",
};

// applies the saved theme before painting to avoid a flash; the default is dark and "sistema" follows the device
const themeScript = `try{var t=localStorage.getItem('tema');if(t!=='claro'&&!(t==='sistema'&&matchMedia('(prefers-color-scheme: light)').matches))document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`${geist.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <AppToaster />
      </body>
    </html>
  );
}
