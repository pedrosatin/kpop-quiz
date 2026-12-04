import type { Locator, Page } from "@playwright/test";

export async function chooseCode(scope: Page | Locator, ids: readonly string[], keyboard = false): Promise<void> {
  const press = async (control: Locator) => {
    if (!keyboard) return control.click();
    await control.focus();
    await control.press("Enter");
  };
  const filled = scope.locator(".code-slot.is-filled");
  for (let left = await filled.count(); left > 0; left--) await press(filled.first());
  for (const id of ids) {
    if (id) await press(scope.locator(`.code-chip[data-qid="${id}"]`));
  }
}
