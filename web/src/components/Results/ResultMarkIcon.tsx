export function ResultMarkIcon({ correct, className }: { correct: boolean; className?: string }) {
  return (
    <svg class={className} width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d={correct ? "M3 8l3 3 7-7" : "M4 4l8 8M12 4l-8 8"} />
    </svg>
  );
}
