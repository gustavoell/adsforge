import type { Metadata } from "next";
import { AjudaBusca } from "./ajuda-busca";

export const metadata: Metadata = { title: "Central de Ajuda" };

export default function AjudaPage() {
  return <AjudaBusca />;
}
