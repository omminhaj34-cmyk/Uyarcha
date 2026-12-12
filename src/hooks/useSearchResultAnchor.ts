import { useEffect } from "react";

export function useSearchResultAnchor(hash: string, exists: boolean) {
  useEffect(() => {
    if (!hash || !exists) return;
    const card = document.getElementById(hash.slice(1));
    card?.scrollIntoView?.({ block: "start" });
    card?.focus({ preventScroll: true });
  }, [hash, exists]);
}
