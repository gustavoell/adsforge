import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AdsForge",
  description: "Criação em massa de campanhas Meta Ads",
};

// aplica o tema salvo antes da pintura para não piscar; o padrão é o escuro
const themeScript = `try{if(localStorage.getItem('tema')!=='claro')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`${geistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        {/* avisos no canto de baixo à direita, ao lado do botão de ajuda (como no painel de referência) */}
        <Toaster theme="dark" position="bottom-right" richColors offset={{ right: 84, bottom: 24 }} />
      </body>
    </html>
  );
}
