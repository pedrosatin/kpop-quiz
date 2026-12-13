import type { MistakesRemainingProps } from "./types";

export function MistakesRemaining({
  mistakesRemaining,
  maxMistakes = 4,
  messages,
  hiddenVisually = false,
}: MistakesRemainingProps) {
  const dots = Array.from({ length: maxMistakes }, (_, i) => ({
    id: `dot-${i + 1}`,
    active: i < mistakesRemaining,
  }));
  const text = messages.connectionsMistakesRemaining(mistakesRemaining);

  return (
    <p class={`hud-item mistakes-remaining${hiddenVisually ? " visually-hidden" : ""}`} aria-live="polite">
      <span class="hud-label">{text}</span>
      <span class="mistakes-dots" aria-hidden="true">
        {dots.map((dot) => (
          <span
            key={dot.id}
            class={`mistake-dot ${dot.active ? "active" : "used"}`}
          />
        ))}
      </span>
    </p>
  );
}
