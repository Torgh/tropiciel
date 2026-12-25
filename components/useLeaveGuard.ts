"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Holds back a link inside the app (and the tab from closing) while there are unsaved changes. */
export function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  const [target, setTarget] = useState<string>();

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.origin !== window.location.origin || a.pathname === window.location.pathname || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
      e.preventDefault();
      e.stopPropagation();
      setTarget(a.pathname + a.search);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return { target: dirty ? target : undefined, stay: () => setTarget(undefined), leave: () => target && router.push(target) };
}
