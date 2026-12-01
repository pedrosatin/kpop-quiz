export interface CardMetric {
  top: number;
  height: number;
}

export interface BoardMetrics {
  metrics: CardMetric[];
  gap: number;
}

export function measureBoardMetrics(list: HTMLElement): BoardMetrics {
  const listTop = list.getBoundingClientRect().top;
  const metrics = Array.from(list.children).map((card) => {
    const rect = card.getBoundingClientRect();
    return { top: rect.top - listTop, height: rect.height };
  });
  let gap = 0;
  if (metrics.length > 1) {
    gap = Math.max(0, metrics[1]!.top - (metrics[0]!.top + metrics[0]!.height));
  } else if (typeof getComputedStyle === "function") {
    const parsed = parseFloat(getComputedStyle(list).rowGap);
    if (Number.isFinite(parsed) && parsed > 0) gap = parsed;
  }
  return { metrics, gap };
}

export function insertionIndex(pointerRelY: number, metrics: readonly CardMetric[], gap: number): number {
  if (metrics.length <= 1) return 0;
  for (let i = 0; i < metrics.length - 1; i++) {
    const metric = metrics[i]!;
    if (pointerRelY < metric.top + metric.height + gap / 2) return i;
  }
  return metrics.length - 1;
}

export function neighborShift(index: number, fromIndex: number, targetIndex: number, draggedSpan: number): number {
  if (index === fromIndex) return 0;
  if (targetIndex > fromIndex && index > fromIndex && index <= targetIndex) return -draggedSpan;
  if (targetIndex < fromIndex && index >= targetIndex && index < fromIndex) return draggedSpan;
  return 0;
}

export function dragOffsetY(
  initialOffsetY: number,
  currentClientY: number,
  startClientY: number,
  currentScrollY: number,
  startScrollY: number,
): number {
  return initialOffsetY + (currentClientY - startClientY) + (currentScrollY - startScrollY);
}

export function autoScrollStep(
  clientY: number,
  viewportHeight: number,
  topZone: number,
  bottomZone: number,
  maxStep: number,
): number {
  if (viewportHeight <= 0) return 0;
  const effectiveTop = Math.min(topZone, viewportHeight / 3);
  const effectiveBottom = Math.min(bottomZone, viewportHeight / 3);
  if (clientY < effectiveTop && effectiveTop > 0) {
    const ratio = Math.min(1, Math.max(0, (effectiveTop - clientY) / effectiveTop));
    return -Math.ceil(ratio * maxStep);
  }
  if (clientY > viewportHeight - effectiveBottom && effectiveBottom > 0) {
    const ratio = Math.min(1, Math.max(0, (clientY - (viewportHeight - effectiveBottom)) / effectiveBottom));
    return Math.ceil(ratio * maxStep);
  }
  return 0;
}
