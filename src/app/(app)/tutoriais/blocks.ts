export type Block = { p: string } | { h: string } | { ul: string[] };

// article text as blocks: "## " becomes a subheading and consecutive "- " lines become a list
export function blocksFromText(body: string[]): Block[] {
  const out: Block[] = [];
  for (const l of body) {
    if (l.startsWith("## ")) out.push({ h: l.slice(3) });
    else if (l.startsWith("- ")) {
      const last = out[out.length - 1];
      if (last && "ul" in last) last.ul.push(l.slice(2));
      else out.push({ ul: [l.slice(2)] });
    } else out.push({ p: l });
  }
  return out;
}
