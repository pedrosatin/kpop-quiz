import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EndActions, END_ACTION_LINK } from "./EndActions";
import { RESULT_GUARD_MS } from "./use-result-action-guard";
import { getMessages } from "../../i18n/catalog";
import { setGameAnalyticsConsent } from "../../lib/game-analytics";

const pt = getMessages("pt-BR");
const en = getMessages("en");
const TEXT = "K-pop Quiz 8/10\nhttps://kpopquiz.online/pt-br/?s=quiz";
const REPORT = {
  game: "connections",
  referenceDate: "2026-11-28",
  puzzleId: "f".repeat(64),
  sources: ["https://en.wikipedia.org/w/index.php?curid=4248909&oldid=1377238242"],
} as const;

function renderActions(props: Partial<Parameters<typeof EndActions>[0]> = {}) {
  return render(
    <EndActions
      locale="pt-BR"
      messages={pt}
      shareText={TEXT}
      analytics={{ game: "quiz", locale: "pt-BR", daily: "no" }}
      report={REPORT}
      {...props}
    />,
  );
}

describe("EndActions", () => {
  let clock = 1000;

  beforeEach(() => {
    clock = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setGameAnalyticsConsent("", false);
    localStorage.clear();
  });

  it.each([
    ["pt-BR", pt],
    ["en", en],
  ] as const)("labels the share button from canShare in %s", (locale, messages) => {
    vi.stubGlobal("navigator", { share: vi.fn<Navigator["share"]>(), clipboard: { writeText: vi.fn<Clipboard["writeText"]>() } });
    renderActions({ locale, messages });
    expect(screen.getByTestId("end-actions-share")).toHaveTextContent(messages.share);
    cleanup();

    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn<Clipboard["writeText"]>() } });
    renderActions({ locale, messages });
    expect(screen.getByTestId("end-actions-share")).toHaveTextContent(messages.copyResult);
  });

  it("puts share first as the primary button, the second action next and the rest as links", () => {
    renderActions({
      secondary: <a class="btn btn-secondary" href="/hoje/">Jogar o de hoje</a>,
      links: <a class={END_ACTION_LINK} href="/arquivo/">Outros dias</a>,
    });
    const actions = screen.getByTestId("end-actions");
    const controls = [...actions.querySelectorAll<HTMLElement>("button, a")];
    expect(controls.map((el) => el.textContent)).toEqual([pt.copyResult, "Jogar o de hoje", "Outros dias", pt.reportAnswer.link]);
    expect(controls[0]).toHaveClass("btn-primary");
    expect(controls[1]).toHaveClass("btn-secondary");
    expect(controls[2]).toHaveClass(END_ACTION_LINK);
    expect(controls[2]).not.toHaveClass("btn");
    expect(controls[3]).toHaveClass(END_ACTION_LINK);
  });

  it.each([
    ["pt-BR", pt, "Resposta errada: Conexões · 2026-11-28", "Esta resposta está errada?", "O relato abre no GitHub e pede uma conta lá."],
    ["en", en, "Wrong answer: Connections · 2026-11-28", "Is this answer wrong?", "The report opens on GitHub and needs an account there."],
  ] as const)("links to a filled GitHub issue and says it needs an account in %s", (locale, messages, title, link, notice) => {
    renderActions({ locale, messages, shareText: "K-pop Quiz #42 · 7/10 🟩🟥" });
    const report = screen.getByRole("link", { name: link });
    expect(report).toHaveAttribute("target", "_blank");
    expect(report).toHaveAttribute("rel", "noopener noreferrer");
    expect(report).toHaveAccessibleDescription(notice);

    const url = new URL(report.getAttribute("href")!);
    expect(`${url.origin}${url.pathname}`).toBe("https://github.com/pedrosatin/kpop-quiz/issues/new");
    expect(url.searchParams.get("template")).toBe("resposta-incorreta.md");
    expect(url.searchParams.get("labels")).toBe("resposta-incorreta");
    expect(url.searchParams.get("title")).toBe(title);
    const body = url.searchParams.get("body")!;
    expect(body).toContain("2026-11-28");
    expect(body).toContain(REPORT.puzzleId);
    expect(body).toContain(locale);
    expect(body).toContain(REPORT.sources[0]);
    expect(report.getAttribute("href")).not.toContain("7%2F10");
    expect(body).not.toContain("🟩");
  });

  it("shares the whole text through the share sheet", async () => {
    const share = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share, clipboard: { writeText: vi.fn<Clipboard["writeText"]>() } });
    renderActions();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.share }));
    });
    expect(share).toHaveBeenCalledWith({ text: TEXT });
    expect(screen.getByTestId("end-actions-share").querySelector(".share-label")).toBeNull();
  });

  it("copies, swaps the label and announces it when asked to", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    const onCopied = vi.fn<() => void>();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderActions({ announce: true, onCopied });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copyResult }));
    });
    expect(writeText).toHaveBeenCalledWith(TEXT);
    expect(onCopied).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("end-actions-share")).toHaveTextContent(pt.copiedToClipboard));
    expect(screen.getByRole("status")).toHaveTextContent(pt.copiedToClipboard);
    const label = screen.getByTestId("end-actions-share").querySelector(".share-label");
    expect(label).toHaveAttribute("data-copied", "");
    expect(label).toHaveAttribute("data-reduced-motion", "fade");
    expect(label).toHaveTextContent(pt.copiedToClipboard);
  });

  it("leaves announcing to the game when announce is off", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined) } });
    renderActions();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copyResult }));
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("opens the manual copy box when neither share nor clipboard takes the text", async () => {
    const onShareFailed = vi.fn<() => void>();
    vi.stubGlobal("navigator", {});
    renderActions({ onShareFailed });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copyResult }));
    });
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: pt.shareTextLabel });
    expect(box.readOnly).toBe(true);
    expect(box.value).toBe(TEXT);
    expect(box).toHaveAccessibleDescription(pt.shareFailed);
    expect(onShareFailed).toHaveBeenCalledTimes(1);
  });

  it("keeps an aborted share sheet silent", async () => {
    const share = vi.fn<Navigator["share"]>().mockRejectedValue(Object.assign(new Error("Abort"), { name: "AbortError" }));
    const writeText = vi.fn<Clipboard["writeText"]>();
    vi.stubGlobal("navigator", { share, clipboard: { writeText } });
    renderActions({ announce: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.share }));
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("ignores a tap right after the result replaces the controls when guarded", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderActions({ guard: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copyResult }));
    });
    expect(writeText).not.toHaveBeenCalled();

    clock += RESULT_GUARD_MS;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copyResult }));
    });
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("reports the share to GA4 with the game context", async () => {
    const gtag = vi.fn<NonNullable<Window["gtag"]>>();
    vi.stubGlobal("gtag", gtag);
    setGameAnalyticsConsent("G-TEST", true);
    vi.stubGlobal("navigator", { share: vi.fn<Navigator["share"]>().mockResolvedValue(undefined) });
    renderActions({ analytics: { game: "quiz", locale: "pt-BR", mode: "standard", daily: "yes" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.share }));
    });
    expect(gtag).toHaveBeenCalledWith(
      "event",
      "share",
      expect.objectContaining({ game: "quiz", content_type: "game_result", daily: "yes", method: "native", mode: "standard" }),
    );
  });

  it("shows the next daily game in place of the second action on the day's result", async () => {
    renderActions({
      daily: { game: "grid", referenceDate: "2026-11-10" },
      secondary: <a class="btn btn-secondary" href="/hoje/">Jogar o de hoje</a>,
    });
    expect(await screen.findByTestId("daily-next")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Jogar o de hoje" })).not.toBeInTheDocument();
  });
});
