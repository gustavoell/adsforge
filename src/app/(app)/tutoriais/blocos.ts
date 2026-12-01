export type Bloco = { p: string } | { h: string } | { ul: string[] };

// texto do artigo em blocos: "## " vira subtítulo e linhas "- " seguidas viram uma lista
export function blocosDoTexto(body: string[]): Bloco[] {
  const out: Bloco[] = [];
  for (const l of body) {
    if (l.startsWith("## ")) out.push({ h: l.slice(3) });
    else if (l.startsWith("- ")) {
      const ult = out[out.length - 1];
      if (ult && "ul" in ult) ult.ul.push(l.slice(2));
      else out.push({ ul: [l.slice(2)] });
    } else out.push({ p: l });
  }
  return out;
}
