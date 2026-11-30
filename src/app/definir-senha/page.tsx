import type { Metadata } from "next";
import { DefinirSenha } from "./form";

// o formulário é de cliente e não exporta metadata: o título "AdsForge | Definir senha" vem desta página
export const metadata: Metadata = { title: "Definir senha" };

export default function DefinirSenhaPage() {
  return <DefinirSenha />;
}
