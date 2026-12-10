"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { ChevronUp, Target } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type TransitionStartFunction } from "react";
import { toast } from "sonner";
import { Select } from "@/components/app/select";
import { IconCalendar, IconCopy, IconDeviceFloppy, IconLoader2, IconMapPin, IconPlus, IconRefresh, IconTargetArrow, IconTrash, IconUsers, IconX } from "@/components/icons/tabler";
import { IconDotsVertical, IconEdit } from "@/components/icons/tabler-audiences";
import { Button } from "@/components/ui/button";
import { defaultTForm, type Geo, type TForm } from "@/lib/bulk/plan";
import { configSummary, toForm, parseGeoKey, PLATFORMS } from "@/lib/audiences";
import { cn } from "@/lib/utils";
import { searchGeo, searchInterests, type Found } from "../criar-campanha/actions";
import { duplicateAudience, deleteAudience, saveAudience } from "./actions";

export type AudienceRow = { id: string; name: string; data: Record<string, unknown>; createdAt: string | null };
export type AudienceAccount = { id: string; name: string };

// reference Input (shadcn): radius 8, token border, input/30 background in dark mode, xs shadow
const field = "h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] dark:bg-input/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 placeholder:text-muted-foreground";
const formatDay = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }) : "-");
const cardClass = "flex flex-col gap-6 rounded-[14px] border border-border bg-card py-6";
// reference DropdownMenu item: icons always gray (even the Excluir trash can), 16px to the text (gap-2 + mr-2)
const menuItem = "relative flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg]:text-muted-foreground";
const th = "h-10 whitespace-nowrap px-2 text-left align-middle font-medium text-foreground";
const Chip = ({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs">{children}<button type="button" aria-label="Remover" onClick={onRemove} className="text-muted-foreground hover:text-foreground">×</button></span>
);

// loading: the loading.tsx frame (the reference draws the screen with the loader in place of the list)
export function AudiencesView({ rows, canWrite, accounts, loading }: { rows: AudienceRow[]; canWrite: boolean; accounts: AudienceAccount[]; loading?: boolean }) {
  const router = useRouter();
  const [modal, setModal] = useState<{ open: boolean; row: AudienceRow | null; k: number }>({ open: false, row: null, k: 0 });
  const openModal = (row: AudienceRow | null) => setModal((m) => ({ open: true, row, k: m.k + 1 }));
  const closeModal = () => setModal((m) => ({ ...m, open: false }));
  const [refreshing, startRefresh] = useTransition();
  const [pending, start] = useTransition();
  const [toDelete, setToDelete] = useState<AudienceRow | null>(null);
  const [deleting, startDelete] = useTransition();
  const latest = rows.filter((r) => r.createdAt).sort((a, b) => b.createdAt!.localeCompare(a.createdAt!))[0];
  const spinning = loading || refreshing;

  const duplicate = (r: AudienceRow) => start(async () => {
    const x = await duplicateAudience(r.id);
    if (x.ok) { toast.success("Público duplicado com sucesso"); router.refresh(); } else toast.error("Erro ao duplicar público", { description: x.error });
  });
  const confirmDelete = (r: AudienceRow) => startDelete(async () => {
    const x = await deleteAudience(r.id);
    if (!x.ok) { toast.error("Erro ao excluir público", { description: x.error }); return; }
    toast.success("Público excluído com sucesso");
    setToDelete(null);
    router.refresh();
  });

  const kpis = [
    { label: "Total de Públicos", value: String(rows.length), icon: IconUsers, color: "bg-primary/10 text-primary" },
    { label: "Mais Utilizado", value: latest?.name ?? "-", icon: IconTargetArrow, color: "bg-success/10 text-success", wrap: true }, // no usage data: uses the most recent
    { label: "Último Criado", value: formatDay(latest?.createdAt ?? null), icon: IconCalendar, color: "bg-blue-500/10 text-blue-600" },
  ];
  return (
    <div>
      <h1 className="sr-only">Públicos</h1>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{rows.length} {rows.length <= 1 ? "público salvo" : "públicos salvos"}</p>
        <div className="flex gap-2">
          <Button variant="outline" className="h-8 px-2.5" disabled={spinning} onClick={() => startRefresh(() => router.refresh())}>
            {spinning ? <IconLoader2 className="mr-2 size-4 animate-spin" /> : <IconRefresh className="mr-2 size-4" />}Atualizar
          </Button>
          {(canWrite || loading) && <Button className="h-8 px-2.5" onClick={() => openModal(null)}><IconPlus className="mr-2 size-4" />Criar Público</Button>}
        </div>
      </div>
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {kpis.map((k) => (
          <div key={k.label} className={cardClass}>
            <div className="p-4">
              <div className="flex items-center gap-3">
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${k.color}`}><k.icon className="size-5" /></span>
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">{k.label}</p>
                  <p className={cn("text-2xl font-bold", k.wrap && "leading-tight break-words")}>{k.value}</p>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      <section className={cardClass}>
        <div className="grid gap-2 px-6">
          <h2 className="leading-none font-semibold">Meus Públicos</h2>
          <p className="text-sm text-muted-foreground">Públicos salvos que podem ser reutilizados em campanhas</p>
        </div>
        <div className="px-6">
          {loading ? (
            <div className="flex items-center justify-center py-12" role="status" aria-label="Carregando"><IconLoader2 className="size-8 animate-spin text-muted-foreground" /></div>
          ) : rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full caption-bottom text-sm">
                <thead>
                  <tr className="border-b transition-colors hover:bg-muted/50">
                    <th className={cn(th, "w-[180px] sm:w-[250px]")}>Nome</th>
                    <th className={th}>Configuração</th>
                    <th className={th}>Criado em</th>
                    {canWrite && <th className={cn(th, "w-[50px]")}>Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b transition-colors last:border-0 hover:bg-muted/50">
                      <td className="p-2 align-middle"><p className="font-medium">{r.name}</p></td>
                      <td className="p-2 align-middle">
                        <div className="flex items-center gap-2"><IconMapPin className="size-4 shrink-0 text-muted-foreground" /><span className="text-sm break-words text-muted-foreground">{configSummary(r.data)}</span></div>
                      </td>
                      <td className="p-2 align-middle"><span className="text-sm text-muted-foreground">{formatDay(r.createdAt)}</span></td>
                      {canWrite && (
                        <td className="p-2 align-middle">
                          <Menu.Root>
                            <Menu.Trigger render={<Button variant="ghost" size="icon" className="aria-expanded:bg-transparent" aria-label={`Ações de ${r.name}`} disabled={pending} />}><IconDotsVertical className="size-4" /></Menu.Trigger>
                            <Menu.Portal>
                              <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
                                <Menu.Popup className="min-w-[8rem] origin-[var(--transform-origin)] rounded-md border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[ending-style]:-translate-y-2 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
                                  <Menu.Item className={menuItem} onClick={() => openModal(r)}><IconEdit className="mr-2 size-4" />Editar</Menu.Item>
                                  <Menu.Item className={menuItem} onClick={() => duplicate(r)}><IconCopy className="mr-2 size-4" />Duplicar</Menu.Item>
                                  <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                                  <Menu.Item className={cn(menuItem, "text-destructive")} onClick={() => setToDelete(r)}><IconTrash className="mr-2 size-4" />Excluir</Menu.Item>
                                </Menu.Popup>
                              </Menu.Positioner>
                            </Menu.Portal>
                          </Menu.Root>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <IconUsers className="mb-4 size-12 text-muted-foreground/50" />
              <h3 className="mb-2 text-lg font-semibold">Nenhum público criado</h3>
              <p className="mb-4 max-w-md text-sm text-muted-foreground">Crie públicos salvos para reutilizar configurações de segmentação em suas campanhas.</p>
              {canWrite && <Button className="gap-2" onClick={() => openModal(null)}><IconPlus className="mr-2 size-4" />Criar Primeiro Público</Button>}
            </div>
          )}
        </div>
      </section>

      <AlertDialog.Root open={!!toDelete} onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-2 text-center sm:text-left">
              <AlertDialog.Title className="text-lg leading-none font-semibold">Excluir Público</AlertDialog.Title>
              <AlertDialog.Description className="text-sm text-muted-foreground">Tem certeza que deseja excluir o público &quot;{toDelete?.name}&quot;? Esta ação não pode ser desfeita.</AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close disabled={deleting} render={<Button variant="outline" />}>Cancelar</AlertDialog.Close>
              <Button className="bg-destructive text-white hover:bg-destructive/90" disabled={deleting} onClick={() => toDelete && confirmDelete(toDelete)}>
                {deleting ? <><IconLoader2 className="mr-2 size-4 animate-spin" />Excluindo...</> : <><IconTrash className="mr-2 size-4" />Excluir</>}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>

      {modal.k > 0 && <AudienceModal open={modal.open} row={modal.row} formKey={modal.k} accounts={accounts} onClose={closeModal} onSaved={() => { closeModal(); router.refresh(); }} />}
    </div>
  );
}

// reference window (Dialog): stays mounted for the exit animation; the form restarts on each open (formKey)
function AudienceModal({ open, row, formKey, accounts, onClose, onSaved }: { open: boolean; row: AudienceRow | null; formKey: number; accounts: AudienceAccount[]; onClose: () => void; onSaved: () => void }) {
  const [busy, start] = useTransition();
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 h-[90vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-border bg-background shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:max-w-6xl">
          <AudienceForm key={formKey} row={row} accounts={accounts} busy={busy} start={start} onClose={onClose} onSaved={onSaved} />
          <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute top-4 right-4 cursor-pointer rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none"><IconX className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function AudienceForm({ row, accounts, busy, start, onClose, onSaved }: { row: AudienceRow | null; accounts: AudienceAccount[]; busy: boolean; start: TransitionStartFunction; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name ?? "");
  const [searchAccount, setSearchAccount] = useState<string | null>(accounts[0]?.id ?? null);
  const [f, setF] = useState<TForm>(row ? toForm(row.data) : defaultTForm);
  const [manual, setManual] = useState(f.platforms.length > 0);
  const [qGeo, setQGeo] = useState("");
  const [qInt, setQInt] = useState("");
  const [searchResults, setSearchResults] = useState<{ source: "geo" | "int"; list: Found[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false); // busy also covers the searches; "Criando..." is only for saving
  const set = (p: Partial<TForm>) => setF({ ...f, ...p });

  const search = (source: "geo" | "int") => start(async () => {
    setError(null);
    const q = source === "geo" ? qGeo : qInt;
    const r = await (source === "geo" ? searchGeo : searchInterests)(searchAccount!, q);
    if (r.ok) setSearchResults({ source, list: r.results }); else setError(r.error);
  });
  const addGeo = (g: Geo) => { if (!f.geo.some((x) => x.type === g.type && x.key === g.key)) set({ geo: [...f.geo, g] }); };
  const addCountryCodes = () => { // no account to search with: country codes (ISO), e.g. BR, US
    const codes = qGeo.split(/[\s,;]+/).map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).map((c) => ({ type: "country" as const, key: c, name: c }));
    if (!codes.length) return setError("Use códigos de país com duas letras, como BR ou US.");
    setError(null);
    set({ geo: [...f.geo, ...codes.filter((n) => !f.geo.some((x) => x.type === "country" && x.key === n.key))] });
    setQGeo("");
  };
  const save = () => start(async () => {
    setError(null);
    setSaving(true);
    const r = await saveAudience({ id: row?.id, name, form: { ...f, platforms: manual ? f.platforms : [] } });
    setSaving(false);
    if (r.ok) { toast.success(row ? "Público atualizado com sucesso" : "Público criado com sucesso"); onSaved(); }
    else { toast.error(row ? "Erro ao atualizar público" : "Erro ao criar público"); setError(r.error); }
  });
  const enter = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); fn(); } };

  const ageRange = f.ageRange ?? [f.ageMin, f.ageMax];
  const section = (title: string, children: React.ReactNode) => (
    <details open className="group rounded-xl border border-foreground/8 bg-muted/20">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold">{title}<ChevronUp className="size-4 text-muted-foreground transition-transform group-not-open:rotate-180" /></summary>
      <div className="space-y-4 px-4 pb-4">{children}</div>
    </details>
  );
  const box = "space-y-1.5 rounded-lg border border-foreground/8 bg-background/40 p-3 text-sm";

  return (
    <div className="flex h-full flex-col md:flex-row">
      <div className="flex min-h-0 w-full shrink-0 flex-col border-b border-border bg-muted/30 p-6 md:w-80 md:border-r md:border-b-0">
        <div className="flex shrink-0 flex-col gap-2 pb-4 text-center sm:text-left">
          <Dialog.Title className="flex items-center gap-2 text-lg leading-none font-semibold">{row ? <IconEdit className="size-5 text-primary" /> : <IconUsers className="size-5 text-primary" />}{row ? "Editar Público" : "Criar Público"}</Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground">{row ? "Atualize as configurações do público" : "Configure um público para reutilizar em campanhas"}</Dialog.Description>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto">
          <div className="space-y-2">
            <label htmlFor="publico-nome" className="flex items-center gap-2 text-sm leading-none font-medium select-none">Nome *</label>
            <input id="publico-nome" className={field} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Digite aqui" />
          </div>
          {/* with no account, the reference still shows the field with "Selecione" */}
          <div className="space-y-2">
            <label htmlFor="publico-conta" className="flex items-center gap-2 text-sm leading-none font-medium select-none">Conta de Anúncio</label>
            <Select id="publico-conta" className={cn(field, "w-fit")} value={searchAccount ?? ""} onChange={(e) => { setSearchAccount(e.target.value); setSearchResults(null); }}>
              {accounts.length ? accounts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>) : <option value="" className="text-muted-foreground">Selecione</option>}
            </Select>
            <p className="text-xs text-muted-foreground">Para buscar opções de segmentação</p>
          </div>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        </div>
        <div className="mt-4 flex shrink-0 flex-col gap-2 pt-4">
          <Button className="w-full" onClick={save} disabled={busy || !name.trim()}>
            {saving ? <><IconLoader2 className="mr-2 size-4 animate-spin" />{row ? "Salvando..." : "Criando..."}</> : <><IconDeviceFloppy className="mr-2 size-4" />{row ? "Salvar Alterações" : "Criar Público"}</>}
          </Button>
          <Button variant="outline" className="w-full" onClick={onClose} disabled={busy}>Cancelar</Button>
        </div>
      </div>

      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold"><Target className="size-4 text-primary" /> Público-alvo</h3>
            <p className="text-xs text-muted-foreground">Com Advantage+, a Meta amplia a segmentação quando achar vantajoso.</p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" role="switch" className="peer sr-only" checked={f.advantage} onChange={(e) => set({ advantage: e.target.checked })} />
            <span className="relative h-5 w-9 rounded-full bg-foreground/15 transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50" />
            Advantage+
          </label>
        </div>

        {section("Controles", <>
          <div className={box}>
            <span className="font-medium">Localizações</span>
            <div className="flex gap-2">
              <input aria-label="Buscar local" className={field} value={qGeo} onChange={(e) => setQGeo(e.target.value)} onKeyDown={enter(() => (searchAccount ? search("geo") : addCountryCodes()))} placeholder={searchAccount ? "Buscar país, região ou cidade" : "Códigos de país: BR, US"} />
              <Button type="button" variant="outline" disabled={busy} onClick={() => (searchAccount ? search("geo") : addCountryCodes())}>{searchAccount ? "Buscar" : "Adicionar"}</Button>
            </div>
            {searchAccount && searchResults?.source === "geo" && (
              <ul className="max-h-36 overflow-y-auto rounded-lg border border-foreground/8">
                {searchResults.list.map((g) => { const k = parseGeoKey(g.key); return k && (
                  <li key={g.key}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => addGeo({ ...k, name: g.name, ...(g.country ? { country: g.country } : {}) })}>{g.name} <span className="text-xs text-muted-foreground">{g.detail}</span></button></li>
                ); })}
                {!searchResults.list.length && <li className="px-3 py-1.5 text-muted-foreground">Nada encontrado.</li>}
              </ul>
            )}
            <div className="flex flex-wrap gap-1.5">{f.geo.map((g) => <Chip key={`${g.type}:${g.key}`} onRemove={() => set({ geo: f.geo.filter((x) => x !== g) })}>{g.name}</Chip>)}</div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={box}><span className="font-medium">Idade mínima</span>
              <input type="number" min={13} max={65} className={field} value={f.ageMin} onChange={(e) => set({ ageMin: Number(e.target.value) })} /></label>
            <label className={box}><span className="font-medium">Idade máxima</span>
              <input type="number" min={13} max={65} className={field} value={f.ageMax} onChange={(e) => set({ ageMax: Number(e.target.value) })} /></label>
          </div>
          <fieldset className={box}>
            <legend className="px-1 font-medium">Posicionamentos</legend>
            <label className="flex items-center gap-2"><input type="radio" name="pos" checked={!manual} onChange={() => setManual(false)} /> Automáticos (recomendado)</label>
            <label className="flex items-center gap-2"><input type="radio" name="pos" checked={manual} onChange={() => { setManual(true); if (!f.platforms.length) set({ platforms: ["facebook", "instagram"] }); }} /> Escolher manualmente</label>
            {manual && (
              <div className="flex flex-wrap gap-3 pl-6">
                {Object.entries(PLATFORMS).map(([k, label]) => (
                  <label key={k} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={f.platforms.includes(k)} onChange={() => set({ platforms: f.platforms.includes(k) ? f.platforms.filter((p) => p !== k) : [...f.platforms, k] })} /> {label}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        </>)}

        {section("Sugestões de público", <>
          <div className={box}>
            <span className="font-medium">Faixa etária sugerida</span>
            <div className="flex items-center gap-2">
              <input type="number" aria-label="Idade sugerida mínima" min={13} max={65} disabled={!f.advantage} className={field} value={ageRange[0]} onChange={(e) => set({ ageRange: [Number(e.target.value), ageRange[1]] })} />
              <span>–</span>
              <input type="number" aria-label="Idade sugerida máxima" min={13} max={65} disabled={!f.advantage} className={field} value={ageRange[1]} onChange={(e) => set({ ageRange: [ageRange[0], Number(e.target.value)] })} />
            </div>
            {!f.advantage && <p className="text-xs text-muted-foreground">Ative o Advantage+ para usar a faixa sugerida.</p>}
          </div>
          <div className={box}>
            <span className="font-medium">Gênero</span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1">
              {([["all", "Todos"], ["1", "Masculino"], ["2", "Feminino"]] as const).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={f.gender === v} onClick={() => set({ gender: v })} className={`h-8 rounded-md text-sm transition-colors ${f.gender === v ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
              ))}
            </div>
          </div>
          <div className={box}>
            <span className="font-medium">Interesses</span>
            {searchAccount ? (
              <>
                <div className="flex gap-2">
                  <input aria-label="Buscar interesse" className={field} value={qInt} onChange={(e) => setQInt(e.target.value)} onKeyDown={enter(() => search("int"))} placeholder="Buscar interesse" />
                  <Button type="button" variant="outline" disabled={busy} onClick={() => search("int")}>Buscar</Button>
                </div>
                {searchResults?.source === "int" && (
                  <ul className="max-h-36 overflow-y-auto rounded-lg border border-foreground/8">
                    {searchResults.list.map((i) => (
                      <li key={i.key}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => !f.interests.some((x) => x.id === i.key) && set({ interests: [...f.interests, { id: i.key, name: i.name }] })}>{i.name} <span className="text-xs text-muted-foreground">{i.detail}</span></button></li>
                    ))}
                    {!searchResults.list.length && <li className="px-3 py-1.5 text-muted-foreground">Nada encontrado.</li>}
                  </ul>
                )}
              </>
            ) : <p className="text-xs text-muted-foreground">Para buscar interesses é preciso ter uma conta conectada em que você possa agir.</p>}
            <div className="flex flex-wrap gap-1.5">{f.interests.map((i) => <Chip key={i.id} onRemove={() => set({ interests: f.interests.filter((x) => x !== i) })}>{i.name}</Chip>)}</div>
          </div>
        </>)}
      </div>
    </div>
  );
}
