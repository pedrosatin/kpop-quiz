import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import validPuzzleJson from "../../../public/data/code-groups.pilot.json";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
import { getMessages } from "../../i18n/catalog";
import { chooseCode, codeChip, findCodeSlots } from "../../test/code-picks";
import { CodeGroupsGame } from "./CodeGroupsGame";

const puzzle = validPuzzleJson as unknown as CodeGroupsPuzzle;

describe("Code submit button", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it.each(["pt-BR", "en"] as const)("tells a screen reader why it is disabled until four groups are chosen (%s)", async (locale) => {
    const messages = getMessages(locale);
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(puzzle)))));
    render(<CodeGroupsGame locale={locale} />);
    await findCodeSlots();
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: messages.codeSubmit });

    expect(submit).toBeDisabled();
    expect(submit).toHaveAccessibleDescription(messages.codeSubmitNeedsAll);
    chooseCode([puzzle.secret[0]!, puzzle.secret[1]!, puzzle.secret[2]!]);
    expect(submit).toHaveAccessibleDescription(messages.codeSubmitNeedsAll);
    expect(screen.getByText(messages.codeSubmitNeedsAll)).not.toBeVisible();

    fireEvent.click(codeChip(puzzle.secret[3]!));
    expect(submit).toBeEnabled();
    expect(submit).not.toHaveAttribute("aria-describedby");
  });
});
