import type { Metadata } from "next";
import { HelpBubble } from "@/components/help-bubble";
import { Page404 } from "@/components/page-404";

// the reference tab title shows only the product name
export const metadata: Metadata = { title: { absolute: "AdsForge" } };

// route that doesn't exist (and notFound() outside the app): no menu, but with the support button, as in the reference
export default function NotFound() {
  return (
    <>
      <Page404 className="min-h-screen" />
      <HelpBubble name="" />
    </>
  );
}
