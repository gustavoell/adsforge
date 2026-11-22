import { isIP } from "node:net";

function v4Public(b: number[]): boolean {
  const [a, c] = b;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && c >= 64 && c <= 127) return false; // CGNAT
  if (a === 169 && c === 254) return false; // link-local / metadata
  if (a === 172 && c >= 16 && c <= 31) return false;
  if (a === 192 && (c === 168 || (c === 0 && b[2] === 0))) return false;
  if (a === 198 && (c === 18 || c === 19)) return false;
  return true;
}

// expande IPv6 em 8 grupos de 16 bits (aceita "::" e cauda dotted-quad)
function v6Groups(ip: string): number[] | null {
  let s = ip.split("%")[0];
  const tail = s.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const [x, y, z, w] = tail.slice(1).map(Number);
    s = s.slice(0, -tail[0].length) + ((x << 8) | y).toString(16) + ":" + ((z << 8) | w).toString(16);
  }
  const [head, rest, extra] = s.split("::");
  if (extra !== undefined) return null;
  const h = head ? head.split(":") : [];
  const r = rest === undefined ? [] : rest ? rest.split(":") : [];
  const fill = rest === undefined ? 0 : 8 - h.length - r.length;
  if (fill < 0 || (rest === undefined && h.length !== 8)) return null;
  const g = [...h, ...Array<string>(fill).fill("0"), ...r].map((x) => parseInt(x, 16));
  return g.length === 8 && g.every((n) => n >= 0 && n <= 0xffff) ? g : null;
}

// true só para endereço IP público roteável (anti-SSRF); qualquer coisa duvidosa -> false
export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return v4Public(ip.split(".").map(Number));
  if (kind !== 6) return false;
  const g = v6Groups(ip);
  if (!g) return false;
  const v4 = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255];
  if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return v4Public(v4); // ::ffff:a.b.c.d
  if (g.slice(0, 7).every((n) => n === 0)) return false; // :: e ::1
  if (g[0] === 0x64 && g[1] === 0xff9b) return false; // NAT64
  if ((g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xff00) === 0xff00) return false;
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentação
  if (g[0] === 0) return false; // ::/16 reservado
  return true;
}
