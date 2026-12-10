import type { Article } from "../ajuda/content";

// the help content does not store the duration: note it here (m:ss) when publishing a new video
const DURATIONS: Record<string, string> = { "visao-geral": "1:23" };

export const duration = (a: Article) => (a.video ? DURATIONS[a.slug] : undefined);
