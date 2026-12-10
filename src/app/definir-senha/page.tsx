import type { Metadata } from "next";
import { SetPasswordForm } from "./form";

// the form is a client component and doesn't export metadata: the "AdsForge | Definir senha" title comes from this page
export const metadata: Metadata = { title: "Definir senha" };

export default function SetPasswordPage() {
  return <SetPasswordForm />;
}
