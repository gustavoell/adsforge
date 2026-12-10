"use client";

import type { ComponentProps } from "react";

// the playlist list opens scrolled to the current video, as in the reference; it only touches the list's own scroll, never the page's
export function ScrollList(props: ComponentProps<"ol">) {
  return (
    <ol
      {...props}
      ref={(ol) => {
        const it = ol?.querySelector<HTMLElement>("[aria-current]");
        // same calculation as the reference: item at 1/3 from the top; the browser clamps between 0 and the max scroll
        if (ol && it) ol.scrollTop = it.offsetTop - ol.clientHeight / 3;
      }}
    />
  );
}
