import { useEffect, useRef, type MutableRef } from "preact/hooks";

export function useQuizRoundLoad(
  requestKey: string,
  load: () => void,
  requestId: MutableRef<number>,
  stopTimer: () => void,
): void {
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    loadRef.current();
    return () => {
      requestId.current += 1;
      stopTimer();
    };
  }, [requestKey, requestId, stopTimer]);
}
