import { fireEvent, screen } from "@testing-library/preact";

export function codeSlots(): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>(".code-slot")];
}

export function codeChip(qid: string): HTMLButtonElement {
  const chip = document.querySelector<HTMLButtonElement>(`.code-chip[data-qid="${qid}"]`);
  if (!chip) throw new Error(`no chip for ${qid}`);
  return chip;
}

export function findCodeSlots(): Promise<HTMLElement[]> {
  return screen.findAllByRole("button", { name: /^(Posição|Position) [1-4]:/ });
}

export function chooseCode(ids: readonly string[], focus = false): void {
  for (const slot of codeSlots()) {
    if (!slot.classList.contains("is-filled")) continue;
    if (focus) slot.focus();
    fireEvent.click(slot);
  }
  for (const id of ids) {
    if (!id) continue;
    const chip = codeChip(id);
    if (focus) chip.focus();
    fireEvent.click(chip);
  }
}
