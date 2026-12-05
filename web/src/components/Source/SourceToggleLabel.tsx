export function SourceToggleLabel({ open, show, hide }: { open: boolean; show: string; hide: string }) {
  return (
    <span class="label-stack">
      <span aria-hidden={open ? "true" : undefined}>{show}</span>
      <span aria-hidden={open ? undefined : "true"}>{hide}</span>
    </span>
  );
}
