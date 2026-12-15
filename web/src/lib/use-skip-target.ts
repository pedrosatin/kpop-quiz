import { useLayoutEffect } from "preact/hooks";

export function useSkipTarget(id: string) {
  useLayoutEffect(() => {
    const node = document.getElementById(id);
    if (!node) return;
    if (node.getAttribute("tabindex") == null) node.setAttribute("tabindex", "-1");
  });
}
