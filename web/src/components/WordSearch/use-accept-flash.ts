import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { CellCoord } from "./types";
import { cellKey } from "./word-search-state";

export const ACCEPT_FLASH_MS = 180;

export function useAcceptFlash() {
  const [justAcceptedKeys, setJustAcceptedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);

  const flash = useCallback((path: CellCoord[]) => {
    setJustAcceptedKeys(new Set(path.map(cellKey)));
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      setJustAcceptedKeys(new Set());
    }, ACCEPT_FLASH_MS);
  }, []);

  return { flash, justAcceptedKeys };
}
