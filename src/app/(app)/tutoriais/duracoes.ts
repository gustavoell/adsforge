import type { Artigo } from "../ajuda/conteudo";

// o conteúdo da ajuda não guarda a duração: anote aqui (m:ss) ao publicar um vídeo novo
const duracoes: Record<string, string> = { "visao-geral": "1:23" };

export const duracao = (a: Artigo) => (a.video ? duracoes[a.slug] : undefined);
