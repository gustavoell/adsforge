import { z } from "zod";

export const PROTECTION_PARAM = "af_p";
export const MAX_ALLOWED_DOMAINS = 20;
export const MAX_ALERT_BODY_BYTES = 4096;

const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const RESERVED_SUFFIXES = [".local", ".localhost", ".internal", ".arpa", ".lan", ".home"];

export function normalizeDomain(raw: string): string | null {
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(s)) {
    try {
      s = new URL(s).hostname.toLowerCase();
    } catch {
      return null;
    }
  } else {
    s = s.replace(/[/?#].*$/, "").replace(/:\d+$/, "");
  }
  s = s.replace(/\.+$/, "");
  if (!s || s.length > 253 || !s.includes(".") || s.includes("*") || IPV4_RE.test(s) || s.includes(":")) return null;
  if (s === "localhost" || RESERVED_SUFFIXES.some((suf) => s.endsWith(suf))) return null;
  const labels = s.split(".");
  if (labels.length < 2 || labels.some((l) => !LABEL_RE.test(l))) return null;
  return s;
}

export function parseAllowedDomains(input: string | string[]): { domains: string[]; invalid: string[] } {
  const parts = Array.isArray(input) ? input : input.split(/[\r\n,;]+/);
  const domains: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const raw of parts) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const norm = normalizeDomain(trimmed);
    if (!norm) {
      invalid.push(trimmed);
      continue;
    }
    if (!seen.has(norm)) {
      seen.add(norm);
      domains.push(norm);
    }
  }
  return { domains, invalid };
}

export function isAllowedHost(host: string, allowedDomains: readonly string[]): boolean {
  const clean = host.trim().toLowerCase().replace(/\.+$/, "");
  if (!clean) return false;
  return allowedDomains.some((d) => {
    const dom = d.trim().toLowerCase().replace(/\.+$/, "");
    return !!dom && (clean === dom || clean.endsWith(`.${dom}`));
  });
}

export function urlMatchesAllowedDomains(url: string, allowedDomains: readonly string[]): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return isAllowedHost(parsed.hostname, allowedDomains);
  } catch {
    return false;
  }
}

export function normalizeRedirectUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!normalizeDomain(u.hostname)) return null;
    const out = u.toString();
    return out.length <= 2048 ? out : null;
  } catch {
    return null;
  }
}

export const protectionInputSchema = z
  .object({
    name: z.string().trim().min(1, "Informe um nome para o perfil").max(80, "Nome muito longo (máximo 80 caracteres)"),
    allowedDomains: z.union([z.string(), z.array(z.string())]).transform((v, ctx) => {
      const { domains, invalid } = parseAllowedDomains(v);
      if (invalid.length) {
        ctx.addIssue({ code: "custom", message: `Domínio inválido: ${invalid.slice(0, 3).join(", ")}` });
        return z.NEVER;
      }
      if (!domains.length) {
        ctx.addIssue({ code: "custom", message: "Informe ao menos um domínio autorizado" });
        return z.NEVER;
      }
      if (domains.length > MAX_ALLOWED_DOMAINS) {
        ctx.addIssue({ code: "custom", message: `Máximo de ${MAX_ALLOWED_DOMAINS} domínios por perfil` });
        return z.NEVER;
      }
      return domains;
    }),
    redirectUrl: z.string().transform((v, ctx) => {
      const u = normalizeRedirectUrl(v);
      if (!u) {
        ctx.addIssue({ code: "custom", message: "Informe uma URL de redirecionamento válida (https://...)" });
        return z.NEVER;
      }
      return u;
    }),
    antiClone: z.boolean(),
    antiSpy: z.boolean(),
    blockCopy: z.boolean().default(false),
    blockIframe: z.boolean().default(true),
    active: z.boolean().default(true),
  })
  .refine((d) => d.antiClone || d.antiSpy, {
    message: "Ative ao menos Anti-Clone ou Anti-Spy.",
    path: ["antiClone"],
  });

export type ProtectionInput = z.infer<typeof protectionInputSchema>;

export const cloneAlertKindSchema = z.enum(["clone", "iframe", "spy"]);
export type CloneAlertKind = z.infer<typeof cloneAlertKindSchema>;

const ALERT_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

export const cloneAlertSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{24,64}$/, "Token inválido"),
  host: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/\.+$/, ""))
    .refine((v) => v.length >= 1 && v.length <= 255 && ALERT_HOST_RE.test(v), "Host inválido"),
  url: z
    .string()
    .trim()
    .max(2048)
    .optional()
    .transform((v) => {
      if (!v) return null;
      try {
        const u = new URL(v);
        return u.protocol === "http:" || u.protocol === "https:" ? u.toString().slice(0, 2048) : null;
      } catch {
        return null;
      }
    }),
  kind: cloneAlertKindSchema,
});

export type CloneAlertPayload = z.infer<typeof cloneAlertSchema>;

export function tokenPrefix(token: string): string {
  return token.slice(0, 8).toLowerCase();
}

// Anexa `af_p=<prefixo>` aos parâmetros de URL sem sobrescrever UTMs ou variáveis {{...}} da Meta.
export function appendProtectionTag(urlTags: string | undefined, prefix: string): string {
  const cleanPrefix = prefix.trim().toLowerCase();
  if (!/^[a-f0-9]{8}$/.test(cleanPrefix)) return urlTags ?? "";
  const pair = `${PROTECTION_PARAM}=${cleanPrefix}`;
  const trimmed = (urlTags ?? "").trim().replace(/^[?&]+|[&]+$/g, "");
  if (!trimmed) return pair;
  const parts = trimmed.split("&").filter(Boolean);
  const idx = parts.findIndex((p) => p.split("=")[0] === PROTECTION_PARAM);
  const next = idx >= 0 ? parts.map((p, i) => (i === idx ? pair : p)) : [...parts, pair];
  const joined = next.join("&");
  return joined.length <= 1000 ? joined : trimmed;
}

// Escapa caracteres que poderiam encerrar <script> ou quebrar literais JS em navegadores.
export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export type SnippetConfig = {
  token: string;
  allowedDomains: readonly string[];
  redirectUrl: string;
  antiClone: boolean;
  antiSpy: boolean;
  blockCopy: boolean;
  blockIframe: boolean;
  endpointUrl: string;
};

// Gera o script defensivo para embutir no <head> da landing page do anunciante.
// Crawlers oficiais da Meta são preservados explicitamente (sem cloaking).
export function generateProtectionSnippet(cfg: SnippetConfig): string {
  const data = safeJsonForScript({
    t: cfg.token,
    d: cfg.allowedDomains.map((d) => d.toLowerCase()),
    r: cfg.redirectUrl,
    e: cfg.endpointUrl,
    c: cfg.antiClone,
    s: cfg.antiSpy,
    k: cfg.blockCopy,
    f: cfg.blockIframe,
  });

  return [
    "<!-- AdsForge: Proteção Anti-Clone / Anti-Spy -->",
    "<script>",
    `(function(){var C=${data};`,
    "var ua=(navigator.userAgent||'').toLowerCase();",
    "if(/facebookexternalhit|facebookcatalog|facebot|meta-externalagent|meta-externalfetcher|meta-externalads|meta-webindexer/.test(ua))return;",
    "var h=(location.hostname||'').toLowerCase().replace(/\\.+$/,'');",
    "var ok=C.d.some(function(d){return h===d||h.slice(-(d.length+1))==='.'+d;});",
    "function send(kind){try{var b=JSON.stringify({token:C.t,host:h||'unknown',url:location.href,kind:kind});",
    "if(navigator.sendBeacon){navigator.sendBeacon(C.e,b);return;}",
    "fetch(C.e,{method:'POST',mode:'cors',keepalive:true,body:b});}catch(_){}}",
    "if(C.c){",
    "if(!ok){send('clone');try{location.replace(C.r);}catch(_){location.href=C.r;}return;}",
    "if(C.f&&window.top!==window.self){send('iframe');try{window.top.location=location.href;}catch(_){document.documentElement.style.display='none';}}",
    "if(C.k){document.addEventListener('contextmenu',function(ev){ev.preventDefault();});",
    "document.addEventListener('dragstart',function(ev){if(ev.target&&ev.target.tagName==='IMG')ev.preventDefault();});",
    "document.addEventListener('keydown',function(ev){var key=(ev.key||'').toLowerCase();if(ev.key==='F12'||((ev.ctrlKey||ev.metaKey)&&(key==='u'||key==='s'))){ev.preventDefault();}});}",
    "}",
    "if(C.s){",
    "var spy=!!navigator.webdriver||/adspy|bigspy|minea|pipiads|dropispy|adheart|poweradspy|spyfu|headlesschrome|puppeteer|playwright|phantomjs/.test(ua);",
    "if(spy)send('spy');",
    "}",
    "})();",
    "</script>",
  ].join("\n");
}
