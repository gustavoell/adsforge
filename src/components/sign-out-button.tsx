"use client";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

export function SignOutButton() {
  async function sair() {
    await createClient().auth.signOut();
    window.location.href = "/login";
  }
  return (
    <Button variant="outline" onClick={sair}>
      <LogOut /> Sair
    </Button>
  );
}
