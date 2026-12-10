import { Inter } from "next/font/google";

const inter = Inter({ variable: "--font-help-center-title", subsets: ["latin"] });

// like the Help Center wrapper in the reference: title font, 24px at the top and 88px free at the end (the floating button does not cover the last card)
export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${inter.variable} pb-16 max-lg:pt-2 max-lg:pb-18`}>{children}</div>;
}
