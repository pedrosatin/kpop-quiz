import type { ComponentChildren } from "preact";

export function SkeletonBar({
  class: className,
  style,
}: {
  class?: string;
  style?: string | Record<string, string | number>;
}) {
  return <span class={["skeleton-bar", className].filter(Boolean).join(" ")} style={style} />;
}

export function SkeletonBars({
  count,
  class: className,
}: {
  count: number;
  class?: string;
}) {
  return Array.from({ length: count }, (_, index) =>
    className === undefined
      ? <SkeletonBar key={index} />
      : <SkeletonBar key={index} class={className} />,
  );
}

export function SkeletonRegion({
  label,
  class: className,
  children,
}: {
  label: string;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <div class={["skeleton-region", className].filter(Boolean).join(" ")}>
      <p class="visually-hidden" role="status">
        {label}
      </p>
      <div class="skeleton-shape" aria-hidden="true">
        {children}
      </div>
      <span class="skeleton-sheen" aria-hidden="true" />
    </div>
  );
}

export function SkeletonLetterGrid({
  size,
  cellClass,
}: {
  size: number;
  cellClass: string;
}) {
  return (
    <div class="word-search-board">
      <div
        class="word-search-grid"
        style={{
          "--grid-rows": size,
          "--grid-cols": size,
        }}
      >
        {Array.from({ length: size }, (_, row) => (
          <div class="word-search-row" key={row}>
            <SkeletonBars count={size} class={cellClass} />
          </div>
        ))}
      </div>
    </div>
  );
}
