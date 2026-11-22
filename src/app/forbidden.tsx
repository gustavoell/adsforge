import Link from "next/link";

export default function Forbidden() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold">403</h1>
      <p>Você não tem permissão para acessar esta página.</p>
      <Link href="/dashboard" className="text-primary hover:underline">Voltar ao dashboard</Link>
    </div>
  );
}
