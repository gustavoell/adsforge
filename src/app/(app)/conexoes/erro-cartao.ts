import { MetaError } from "@/lib/meta/client";
import { mensagemMeta } from "@/lib/meta/erros";

// erro de sincronização gravado antes do mensagemMeta (texto cru da Meta, em inglês): o cartão mostra a mensagem em português
const CRU_TOKEN = /oauth|access token|session has (expired|been invalidated)/i;
export const erroDoCartao = (e: string | null) => (e && CRU_TOKEN.test(e) ? mensagemMeta(new MetaError(e, 190, "auth", e, undefined, undefined, e)) : e);
