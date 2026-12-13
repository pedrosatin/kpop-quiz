import { act, renderHook } from "@testing-library/preact";
import { describe, expect, it, vi } from "vitest";
import { useGiveUpConfirm } from "./use-give-up-confirm";

describe("useGiveUpConfirm", () => {
  it("opens on request and shuts on close without giving up", async () => {
    const { result } = renderHook(() => useGiveUpConfirm());
    const giveUp = vi.fn<() => void>();
    expect(result.current.confirmGiveUpOpen).toBe(false);

    await act(() => result.current.requestGiveUp());
    expect(result.current.confirmGiveUpOpen).toBe(true);

    await act(() => result.current.closeGiveUpConfirm());
    expect(result.current.confirmGiveUpOpen).toBe(false);
    await act(() => result.current.confirmGiveUp(giveUp));
    expect(giveUp).not.toHaveBeenCalled();
  });

  it("shuts the dialog before the game gives up", async () => {
    const { result } = renderHook(() => useGiveUpConfirm());
    await act(() => result.current.requestGiveUp());
    const { confirmGiveUp } = result.current;
    // A give-up that confirms again finds the dialog shut.
    const giveUp = vi.fn<() => void>(() => confirmGiveUp(giveUp));

    await act(() => confirmGiveUp(giveUp));

    expect(giveUp).toHaveBeenCalledTimes(1);
    expect(result.current.confirmGiveUpOpen).toBe(false);
  });

  it("gives up once for two confirms in the same tick", async () => {
    const { result } = renderHook(() => useGiveUpConfirm());
    const giveUp = vi.fn<() => void>();
    await act(() => result.current.requestGiveUp());

    await act(() => {
      result.current.confirmGiveUp(giveUp);
      result.current.confirmGiveUp(giveUp);
    });

    expect(giveUp).toHaveBeenCalledTimes(1);
  });

  it("ignores a confirm in the same tick as a close", async () => {
    const { result } = renderHook(() => useGiveUpConfirm());
    const giveUp = vi.fn<() => void>();
    await act(() => result.current.requestGiveUp());

    await act(() => {
      result.current.closeGiveUpConfirm();
      result.current.confirmGiveUp(giveUp);
    });

    expect(giveUp).not.toHaveBeenCalled();
    expect(result.current.confirmGiveUpOpen).toBe(false);
  });

  // ConfirmDialog reruns its focus effect when onCancel changes.
  it("keeps the same callbacks across renders", async () => {
    const { result, rerender } = renderHook(() => useGiveUpConfirm());
    const first = result.current;
    await act(() => result.current.requestGiveUp());
    rerender();

    expect(result.current.requestGiveUp).toBe(first.requestGiveUp);
    expect(result.current.closeGiveUpConfirm).toBe(first.closeGiveUpConfirm);
    expect(result.current.confirmGiveUp).toBe(first.confirmGiveUp);
  });
});
