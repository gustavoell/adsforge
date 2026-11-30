import { redirect } from "next/navigation";

// só redireciona: sem tela para validar, o dev registrava "Could not validate `instant`" a cada visita a "/"
export const instant = false;

export default function Home() {
  redirect("/dashboard");
}
