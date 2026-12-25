"use client";

import { useCallback, useEffect, useState } from "react";
import type { AppTab } from "./Nav";

/** The view and the open offer. Without a tab the offer decides where it is shown (links from Claude have only ?job=). */
export interface BoardNav {
  tab?: AppTab;
  job?: string;
}

const TAB_KEY = "tropiciel.tab";
const asTab = (v: string | null | undefined): AppTab | undefined => (v === "today" || v === "inbox" || v === "pipeline" ? v : undefined);

function read(): BoardNav {
  const params = new URLSearchParams(window.location.search);
  const job = params.get("job") ?? undefined;
  let tab = asTab(params.get("tab"));
  if (!tab && !job) {
    try {
      tab = asTab(localStorage.getItem(TAB_KEY) ?? localStorage.getItem("jobdeck.tab"));
    } catch {
      /* storage blocked */
    }
  }
  return { tab, job };
}

/** Keeps the view and the open offer in the address, so that Back, refresh and a copied link lead to the same place. */
export function useBoardNav() {
  const [nav, setNav] = useState<BoardNav>({});

  useEffect(() => {
    const sync = () => setNav(read());
    const first = setTimeout(sync, 0);
    window.addEventListener("popstate", sync);
    return () => {
      clearTimeout(first);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  /** `replace`: no new step for Back, e.g. when going through the inbox with J and K. */
  const go = useCallback((to: BoardNav, replace = false) => {
    setNav(to);
    const params = new URLSearchParams();
    if (to.tab) params.set("tab", to.tab);
    if (to.job) params.set("job", to.job);
    const url = params.size ? `/?${params}` : "/";
    if (url !== window.location.pathname + window.location.search) window.history[replace ? "replaceState" : "pushState"](null, "", url);
    try {
      if (to.tab) localStorage.setItem(TAB_KEY, to.tab);
    } catch {
      /* storage blocked */
    }
  }, []);

  return { nav, go };
}
