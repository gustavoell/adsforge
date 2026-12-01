import { Inter } from "next/font/google";

const inter = Inter({ variable: "--font-help-center-title", subsets: ["latin"] });

// como o wrapper da Central na referência: fonte dos títulos, 24px no topo e 88px livres no fim (o botão flutuante não cobre o último cartão)
export default function AjudaLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${inter.variable} pb-16 max-lg:pt-2 max-lg:pb-18`}>{children}</div>;
}
