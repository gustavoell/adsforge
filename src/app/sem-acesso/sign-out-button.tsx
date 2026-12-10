"use client";
import { createClient } from "@/lib/supabase/browser";
import { primaryButtonClass } from "../(auth)/auth-frame";

export function SignOutButton() {
  async function signOut() {
    await createClient().auth.signOut();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload on logout to clear client state and the session cache
    window.location.href = "/login";
  }
  return <button type="button" onClick={signOut} className={primaryButtonClass}>Sair</button>;
}
