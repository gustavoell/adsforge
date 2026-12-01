import type { Metadata } from "next";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { agregarNotas, type Nota } from "./avaliacoes";
import { TutoriaisView } from "./tutoriais-view";

export const metadata: Metadata = { title: "Tutoriais" };

// média de cada vídeo para os cartões; o RLS só deixa membros lerem (sem notas se falhar)
async function lerNotas(): Promise<Record<string, Nota>> {
  await connection(); // por requisição: sem isso o cacheComponents tenta pré-renderizar a leitura
  const sb = await createClient();
  const { data } = await sb.from("tutorial_ratings").select("slug,stars");
  return agregarNotas(data ?? []);
}

// a promessa vai sem await: a lista aparece na hora e só a nota de cada cartão espera o banco
export default function TutoriaisPage() {
  return <TutoriaisView notas={lerNotas().catch(() => ({}))} />;
}
