import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  afterEach(() => {
    cleanup();
  });

  it("does not render when closed", () => {
    const { container } = render(
      <ConfirmDialog
        isOpen={false}
        title="Title"
        body="Body"
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onConfirm={vi.fn<() => void>()}
        onCancel={vi.fn<() => void>()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("exposes an accessible dialog name and description", () => {
    render(
      <ConfirmDialog
        isOpen={true}
        title="Desistir da partida?"
        body="Você perde o progresso desta partida."
        confirmLabel="Sim, desistir"
        cancelLabel="Cancelar"
        onConfirm={vi.fn<() => void>()}
        onCancel={vi.fn<() => void>()}
      />
    );

    const dialog = screen.getByRole("dialog", { name: "Desistir da partida?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Você perde o progresso desta partida.");
  });

  it("focuses Cancel by default and restores focus on cancel", async () => {
    const onCancel = vi.fn<() => void>();
    const trigger = document.createElement("button");
    trigger.textContent = "Open";
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(
      <ConfirmDialog
        isOpen={true}
        title="Title"
        body="Body"
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onConfirm={vi.fn<() => void>()}
        onCancel={onCancel}
      />
    );

    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <ConfirmDialog
        isOpen={false}
        title="Title"
        body="Body"
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onConfirm={vi.fn<() => void>()}
        onCancel={onCancel}
      />
    );
    await waitFor(() => expect(trigger).toHaveFocus());
    trigger.remove();
  });

  it("calls onCancel on Escape and backdrop click", () => {
    const onCancel = vi.fn<() => void>();
    const { container } = render(
      <ConfirmDialog
        isOpen={true}
        title="Title"
        body="Body"
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onConfirm={vi.fn<() => void>()}
        onCancel={onCancel}
      />
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector(".modal-backdrop")!);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("confirms only once on repeated clicks", () => {
    const onConfirm = vi.fn<() => void>();
    render(
      <ConfirmDialog
        isOpen={true}
        title="Title"
        body="Body"
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onConfirm={onConfirm}
        onCancel={vi.fn<() => void>()}
      />
    );

    const confirm = screen.getByRole("button", { name: "Confirm" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab focus inside the dialog", () => {
    render(
      <ConfirmDialog
        isOpen={true}
        title="Title"
        body="Body"
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onConfirm={vi.fn<() => void>()}
        onCancel={vi.fn<() => void>()}
      />
    );

    const dialog = screen.getByRole("dialog");
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Confirm" });
    cancel.focus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).toBe(confirm);
  });
});
