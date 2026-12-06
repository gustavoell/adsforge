"use client";
import { createClient } from "@/lib/supabase/browser";
import { principal } from "../(auth)/moldura";

export function Sair() {
  async function sair() {
    await createClient().auth.signOut();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa no logout para limpar estado do cliente e cache da sessão
    window.location.href = "/login";
  }
  return <button type="button" onClick={sair} className={principal}>Sair</button>;
}
