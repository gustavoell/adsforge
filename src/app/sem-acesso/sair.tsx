"use client";
import { createClient } from "@/lib/supabase/browser";
import { principal } from "../(auth)/moldura";

export function Sair() {
  async function sair() {
    await createClient().auth.signOut();
    window.location.href = "/login";
  }
  return <button type="button" onClick={sair} className={principal}>Sair</button>;
}
