"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconAlertTriangle, IconBan, IconCopy, IconPlus } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campanhas";
import { IconActivity } from "@/components/icons/tabler-configuracoes";
import { IconKey } from "@/components/icons/tabler-dashboard";
import { Button } from "@/components/ui/button";
import { comandoClaudeCode, configMcp } from "@/lib/mcp/config";
import { cn } from "@/lib/utils";
import { btn } from "../settings-card";
import { atividadeChave, criarChave, renomearChave, revogarChave, type Chamada } from "./actions";

export type ChaveLinha = { id: string; nome: string; prefixo: string; criada: string; ultimoUso: string | null; revogada: boolean; escrita: boolean; minha: boolean; autor: string | null };

const cartao = "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm";
const campo = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const selo = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap";
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Nunca");

type Janela = { tipo: "nova" } | { tipo: "editar"; chave: ChaveLinha } | { tipo: "revogar"; chave: ChaveLinha } | { tipo: "atividade"; chave: ChaveLinha; chamadas: Chamada[] | null; erro?: string };

async function copiar(texto: string, oque: string) {
  try { await navigator.clipboard.writeText(texto); toast.success(`${oque} copiad${oque.endsWith("a") ? "a" : "o"}.`); } catch { toast.error("Não foi possível copiar."); }
}

function Copiavel({ texto, rotulo }: { texto: string; rotulo: string }) {
  return (
    <div className="relative">
      <pre className="rounded-md border bg-muted/50 p-3 pr-12 text-xs break-words whitespace-pre-wrap">{texto}</pre>
      <Button variant="ghost" size="icon" className="absolute top-2 right-2" aria-label={`Copiar ${rotulo.toLowerCase()}`} onClick={() => copiar(texto, rotulo)}><IconCopy className="size-4" /></Button>
    </div>
  );
}

export function IntegracoesView({ chaves, url, semMigracao, erro, podeEscrita, semEscrita }: { chaves: ChaveLinha[]; url: string; semMigracao: boolean; erro: boolean; podeEscrita: boolean; semEscrita: boolean }) {
  const router = useRouter();
  const [janela, setJanela] = useState<Janela | null>(null);
  const [nome, setNome] = useState("");
  const [escrita, setEscrita] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [nova, setNova] = useState<string | null>(null); // chave recém-criada: só nesta tela, até sair dela
  const [busy, start] = useTransition();

  const abrir = (j: Janela) => { setFalha(null); setNome(j.tipo === "editar" ? j.chave.nome : ""); setEscrita(false); setJanela(j); };
  const fechar = () => !busy && setJanela(null);
  const enviar = () => start(async () => {
    if (!janela) return;
    const r = janela.tipo === "nova" ? await criarChave(nome, escrita) : janela.tipo === "editar" ? await renomearChave(janela.chave.id, nome) : janela.tipo === "revogar" ? await revogarChave(janela.chave.id) : null;
    if (!r) return setJanela(null);
    if (!r.ok) return setFalha(r.error);
    if ("chave" in r) setNova(r.chave as string);
    else toast.success(janela.tipo === "revogar" ? "Chave revogada." : "Nome atualizado.");
    if (janela.tipo !== "nova") setJanela(null);
    router.refresh();
  });
  const verAtividade = (chave: ChaveLinha) => {
    setJanela({ tipo: "atividade", chave, chamadas: null });
    start(async () => {
      const r = await atividadeChave(chave.id);
      setJanela({ tipo: "atividade", chave, chamadas: r.ok ? r.chamadas : [], erro: r.ok ? undefined : r.error });
    });
  };

  const titulo = janela?.tipo === "nova" ? (nova ? "Chave criada" : "Nova chave") : janela?.tipo === "editar" ? "Editar chave" : janela?.tipo === "revogar" ? "Revogar chave" : janela ? `Atividade: ${janela.chave.nome}` : "";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 lg:px-8">
      <section className={cartao}>
        <div className="flex flex-row items-start justify-between gap-4 px-6">
          <div className="grid gap-2">
            <h2 className="flex items-center gap-2 leading-none font-semibold"><IconKey className="size-5 text-muted-foreground" />Chaves do assistente de IA</h2>
            <p className="text-sm text-muted-foreground">Chaves que deixam um assistente de IA consultar a sua conta pelo servidor MCP do AdsForge.</p>
          </div>
          <Button className={btn} disabled={semMigracao} onClick={() => { setNova(null); abrir({ tipo: "nova" }); }}>Nova chave <IconPlus className="size-4" /></Button>
        </div>
        <div className="px-6">
          <div role="note" className="mb-4 grid grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 rounded-lg border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-500">
            <IconAlertTriangle className="size-4 translate-y-0.5" />
            <p>{semMigracao ? "Aplicar a migração 0022 (supabase/migrations/0022_integracoes.sql) para criar e usar as chaves." : "Recurso em teste. Por padrão a chave só lê: o assistente consulta contas, fila, campanhas e o Dashboard. Só o dono pode criar chave com escrita (pausar, ativar e alterar orçamento)."}</p>
          </div>
          <div className="relative w-full overflow-x-auto">
            <table className="w-full table-auto caption-bottom text-sm">
              <thead className="[&_tr]:border-b">
                <tr>{["Nome", "Permissão", "Status", "Último uso", "Expira"].map((h) => <th key={h} className="h-10 px-2 text-left align-middle font-medium whitespace-nowrap">{h}</th>)}<th className="h-10 px-2 text-right align-middle font-medium">Ações</th></tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {!chaves.length ? (
                  <tr><td colSpan={6} className="h-24 text-center text-muted-foreground">{semMigracao ? "Aplicar a migração 0022" : erro ? "Não foi possível carregar as chaves." : "Nenhuma chave criada."}</td></tr>
                ) : chaves.map((k) => (
                  <tr key={k.id} className="border-b">
                    <td className="p-2 align-middle">
                      <div className="font-medium">{k.nome}</div>
                      <div className="text-xs text-muted-foreground"><code className="font-mono">{k.prefixo}…</code>{k.autor && <> · de {k.autor}</>}</div>
                    </td>
                    <td className="p-2 align-middle whitespace-nowrap">{k.escrita ? "Leitura e escrita" : "Leitura"}</td>
                    <td className="p-2 align-middle"><span className={cn(selo, k.revogada ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-success/30 bg-success/10 text-success")}>{k.revogada ? "Revogada" : "Ativa"}</span></td>
                    <td className="p-2 align-middle whitespace-nowrap">{quando(k.ultimoUso)}</td>
                    <td className="p-2 align-middle">Nunca</td>
                    <td className="p-2 text-right align-middle whitespace-nowrap">
                      <Button variant="ghost" size="icon-sm" aria-label={`Atividade de ${k.nome}`} title="Atividade" onClick={() => verAtividade(k)}><IconActivity className="size-4" /></Button>
                      {k.minha && !k.revogada && <>
                        <Button variant="ghost" size="icon-sm" aria-label={`Editar ${k.nome}`} title="Editar" onClick={() => abrir({ tipo: "editar", chave: k })}><IconPencil className="size-4" /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Revogar ${k.nome}`} title="Revogar" className="text-destructive" onClick={() => abrir({ tipo: "revogar", chave: k })}><IconBan className="size-4" /></Button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={cartao}>
        <div className="grid gap-2 px-6">
          <h2 className="leading-none font-semibold">Como conectar</h2>
          <p className="text-sm text-muted-foreground">Configuração do servidor MCP no seu assistente.</p>
        </div>
        <div className="space-y-3 px-6">
          <p className="text-sm text-muted-foreground">Endereço do servidor (Streamable HTTP): <code className="font-mono break-all text-foreground">{url}</code></p>
          <p className="text-sm text-muted-foreground">Adicione um bloco como este em <code className="font-mono">mcpServers</code> do assistente{nova ? " (já com a chave que você acabou de criar)" : ", trocando SUA_CHAVE pela chave criada"}.</p>
          <Copiavel texto={configMcp(url, nova)} rotulo="Configuração" />
          <p className="text-sm text-muted-foreground">No Claude Code, pelo terminal:</p>
          <Copiavel texto={comandoClaudeCode(url, nova)} rotulo="Comando" />
        </div>
      </section>

      <Modal bare className="max-w-lg" open={!!janela} onClose={fechar} title={titulo} busy={busy} error={falha}
        finishLabel={janela?.tipo === "nova" ? (nova ? "Fechar" : "Criar chave") : janela?.tipo === "editar" ? "Salvar" : janela?.tipo === "revogar" ? "Revogar" : "Fechar"}
        finishVariant={janela?.tipo === "revogar" ? "destructive" : undefined} alerta={janela?.tipo === "revogar"}
        finishDisabled={((janela?.tipo === "nova" && !nova) || janela?.tipo === "editar") && !nome.trim()}
        onFinish={janela?.tipo === "atividade" || (janela?.tipo === "nova" && nova) ? fechar : enviar}>
        {janela?.tipo === "nova" && nova ? (
          <div className="space-y-3 text-sm">
            <p>Copie a chave agora: <strong>ela não aparece de novo</strong>. Se perder, revogue e crie outra.</p>
            <Copiavel texto={nova} rotulo="Chave" />
            <p className="text-muted-foreground">O bloco &quot;Como conectar&quot; já mostra a configuração com esta chave até você sair da página.</p>
          </div>
        ) : janela?.tipo === "nova" || janela?.tipo === "editar" ? (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (nome.trim()) enviar(); }}>
            <label htmlFor="chave-nome" className="text-sm font-medium">Nome</label>
            <input id="chave-nome" data-autofocus className={campo} maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Claude Code" />
            <p className="text-xs text-muted-foreground">Só para você reconhecer a chave na lista.</p>
            {janela.tipo === "nova" && podeEscrita && (
              <div className="mt-4 grid gap-2 rounded-lg border bg-muted/30 p-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-1" checked={escrita} disabled={semEscrita} onChange={(e) => setEscrita(e.target.checked)} />
                  <span>
                    <strong className="font-medium">Permitir escrita</strong>
                    <span className="block text-xs text-muted-foreground">{semEscrita ? "Aplique a migração 0030 (supabase/migrations/0030_mcp_escrita.sql) para liberar." : "O assistente poderá pausar, ativar e alterar o orçamento de campanhas, conjuntos e anúncios publicados pelo AdsForge. Para ativar ele precisa mandar confirmar: true, e deve pedir a sua confirmação antes, mas é o assistente quem a envia."}</span>
                  </span>
                </label>
                {escrita && (
                  <p role="alert" className="flex items-start gap-2 text-xs text-destructive"><IconAlertTriangle className="size-4 shrink-0" />Atenção: as mudanças valem na Meta na hora e afetam a entrega e o gasto real. Quem tiver esta chave age em seu nome em todas as contas; não dá para tirar a escrita depois, só revogar a chave.</p>
                )}
              </div>
            )}
          </form>
        ) : janela?.tipo === "revogar" ? (
          <p className="text-sm">Revogar <strong>{janela.chave.nome}</strong>? O assistente que usa esta chave perde o acesso na hora, e não dá para desfazer.</p>
        ) : janela?.tipo === "atividade" ? (
          janela.chamadas === null ? <p className="text-sm text-muted-foreground">Carregando…</p>
          : janela.erro ? <p className="text-sm text-destructive">{janela.erro}</p>
          : !janela.chamadas.length ? <p className="text-sm text-muted-foreground">Nenhuma chamada ainda.</p>
          : (
            <ul className="max-h-80 divide-y overflow-y-auto text-sm">
              {janela.chamadas.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                  <code className="font-mono text-xs">{c.tool}</code>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">{quando(c.created_at)}<span className={cn(selo, c.result === "ok" ? "border-success/30 text-success" : "border-destructive/30 text-destructive")}>{c.result === "ok" ? "OK" : "Erro"}</span></span>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </Modal>
    </div>
  );
}
