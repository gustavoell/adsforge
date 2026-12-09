// Limite de anúncios por página da Marketing API: GET /act_{id}/ads_volume?show_breakdown_by_actor=true
// devolve uma linha por página (actor_id é sempre o page ID) com o uso e o limite atuais.
export type AdsVolumeRow = {
  actor_id?: unknown;
  ads_running_or_in_review_count?: unknown;
  limit_on_ads_running_or_in_review?: unknown;
  ad_limit_set_by_page_admin?: unknown;
  ads_running_or_in_review_count_subject_to_limit_set_by_page?: unknown;
};

export const ADS_VOLUME_FIELDS = [
  "actor_id",
  "ads_running_or_in_review_count",
  "limit_on_ads_running_or_in_review",
  "ad_limit_set_by_page_admin",
  "ads_running_or_in_review_count_subject_to_limit_set_by_page",
].join(",");

export type VolumePagina = { running: number; limit: number | null };

const inteiro = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
const livres = (v: VolumePagina) => (v.limit === null ? Infinity : v.limit - v.running);

// Cada linha pode trazer dois limites, cada um com a própria contagem: o da Meta e o que o admin da página definiu
// para a BM da conta (a contagem deste vale para o grupo de contas). A mesma página também aparece em várias contas.
// Fica o par uso/limite que deixa menos slots livres, para nunca mostrar mais do que alguma conta consegue publicar;
// sem limite em lugar nenhum, fica o maior uso visto e limite null.
export function agregarVolume(respostas: AdsVolumeRow[][]): Map<string, VolumePagina> {
  const out = new Map<string, VolumePagina>();
  for (const linhas of respostas) {
    for (const l of linhas) {
      const id = typeof l.actor_id === "string" && /^\d+$/.test(l.actor_id) ? l.actor_id : null;
      const running = inteiro(l.ads_running_or_in_review_count);
      if (!id || running === null) continue;
      const candidatos: VolumePagina[] = [{ running, limit: inteiro(l.limit_on_ads_running_or_in_review) }];
      const limiteAdmin = inteiro(l.ad_limit_set_by_page_admin);
      const usoAdmin = inteiro(l.ads_running_or_in_review_count_subject_to_limit_set_by_page);
      if (limiteAdmin !== null && usoAdmin !== null) candidatos.push({ running: usoAdmin, limit: limiteAdmin });
      for (const c of candidatos) {
        const atual = out.get(id);
        if (!atual) out.set(id, c);
        else if (livres(c) < livres(atual) || (c.limit === null && atual.limit === null && c.running > atual.running)) out.set(id, c);
      }
    }
  }
  return out;
}
