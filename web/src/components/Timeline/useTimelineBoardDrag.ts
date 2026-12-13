import { useCallback, useEffect, useRef } from "preact/hooks";
import type { RefObject } from "preact";
import { finishDragSession, startDragSession, type DragSession } from "./timeline-drag-session";
import type { DragReleaseMotion } from "./useTimelineBoardItems";

interface UseTimelineBoardDragProps {
  itemCount: number;
  isSubmitted: boolean;
  wrapperRef: RefObject<HTMLDivElement>;
  listRef: RefObject<HTMLOListElement>;
  onReorder?: ((fromIndex: number, toIndex: number) => void) | undefined;
  onMoved: (fromIndex: number, toIndex: number, release?: DragReleaseMotion) => void;
}

export function useTimelineBoardDrag({
  itemCount,
  isSubmitted,
  wrapperRef,
  listRef,
  onReorder,
  onMoved,
}: UseTimelineBoardDragProps) {
  const sessionRef = useRef<DragSession | null>(null);
  const latestProps = useRef({ itemCount, isSubmitted, onReorder, onMoved });
  latestProps.current = { itemCount, isSubmitted, onReorder, onMoved };

  const finishDrag = useCallback(
    (session: DragSession, cancelled: boolean) => {
      if (sessionRef.current !== session) return;
      sessionRef.current = null;
      const { itemCount: count, onMoved: move, onReorder: reorder } = latestProps.current;
      finishDragSession(session, cancelled, {
        itemCount: count,
        list: listRef.current,
        wrapper: wrapperRef.current,
        onReorder: reorder,
        onMoved: move,
      });
    },
    [listRef, wrapperRef],
  );

  const handlePointerDown = useCallback(
    (index: number, event: PointerEvent) => {
      if (latestProps.current.isSubmitted || sessionRef.current !== null) return;
      sessionRef.current = startDragSession({
        index,
        event,
        listRef,
        wrapperRef,
        isCurrentSession: (active) => sessionRef.current === active,
        onEnd: finishDrag,
      });
    },
    [finishDrag, listRef, wrapperRef],
  );

  useEffect(() => {
    if (isSubmitted && sessionRef.current) finishDrag(sessionRef.current, true);
  }, [finishDrag, isSubmitted]);

  useEffect(() => {
    return () => {
      if (sessionRef.current) finishDrag(sessionRef.current, true);
    };
  }, [finishDrag]);

  return { handlePointerDown };
}
