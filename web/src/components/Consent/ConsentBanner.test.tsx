import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_BANNER_HEIGHT_VAR,
  CONSENT_PENDING_ATTRIBUTE,
  CONSENT_STORAGE_KEY,
  ConsentBanner,
  OPEN_CONSENT_PREFERENCES_EVENT,
} from "./ConsentBanner";
import { setGameAnalyticsConsent, useGameAnalytics } from "../../lib/game-analytics";
import { getMessages } from "../../i18n/catalog";
import { throwOnLocalStorage } from "../../test/throwing-storage";

const GA_ID = "G-TEST123456";
const PRIVACY_URL = "/pt-br/privacidade/";
const messages = getMessages("pt-BR");
const ACCEPT = messages.consentAccept;
const REJECT = messages.consentReject;

function gaScripts(): HTMLScriptElement[] {
  return Array.from(document.head.querySelectorAll("script")).filter((s) =>
    s.src.includes("googletagmanager.com")
  );
}

async function openPreferences(): Promise<void> {
  await act(() => {
    window.dispatchEvent(new Event(OPEN_CONSENT_PREFERENCES_EVENT));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  setGameAnalyticsConsent("", false);
  window.localStorage.clear();
  for (const s of gaScripts()) {
    s.remove();
  }
  delete (window as unknown as Record<string, unknown>).gtag;
  delete (window as unknown as Record<string, unknown>).dataLayer;
  delete (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`];
  document.body.innerHTML = "";
  document.documentElement.removeAttribute(CONSENT_PENDING_ATTRIBUTE);
});

describe("ConsentBanner", () => {
  it("focuses Reject when consent is pending so the first useful Tab stays on the banner", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    const reject = await screen.findByRole("button", { name: REJECT });
    await waitFor(() => expect(reject).toHaveFocus());
    expect(document.documentElement).toHaveAttribute(CONSENT_PENDING_ATTRIBUTE);
  });

  it("revokes analytics and removes GA cookies after a choice in another tab", async () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, "accepted");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    document.cookie = "_ga=sample; path=/";
    document.cookie = "_ga_TEST=sample; path=/";
    document.cookie = "unrelated=keep; path=/";
    await act(() => {
      localStorage.setItem(CONSENT_STORAGE_KEY, "rejected");
      window.dispatchEvent(new StorageEvent("storage", { key: CONSENT_STORAGE_KEY, newValue: "rejected" }));
    });
    expect((window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]).toBe(true);
    expect(document.cookie).not.toContain("_ga");
    expect(document.cookie).toContain("unrelated=keep");
    document.cookie = "unrelated=; Max-Age=0; path=/";
  });

  it("gates real game lifecycle on acceptance and revocation without replay", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    const game = renderHook(({ finished }) => useGameAnalytics({ game: "quiz", locale: "pt-BR", isDaily: () => false, outcome: null }, finished), {
      initialProps: { finished: false },
    });
    await act(() => game.result.current.start());
    expect(gaScripts()).toHaveLength(0);
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const dataLayer = (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer;
    const events = () => dataLayer.map((entry) => Array.from(entry)).filter((entry) => entry[0] === "event");
    await act(() => game.result.current.start());
    expect(events()).toEqual([]);
    game.rerender({ finished: true });
    expect(events().map((entry) => entry[1])).toEqual(["game_complete"]);
    await act(() => game.result.current.reset());
    game.rerender({ finished: false });
    await act(() => game.result.current.start());
    await openPreferences();
    fireEvent.click(screen.getByRole("button", { name: REJECT }));
    game.rerender({ finished: true });
    await openPreferences();
    fireEvent.click(screen.getByRole("button", { name: ACCEPT }));
    game.rerender({ finished: true });
    expect(events().map((entry) => entry[1])).toEqual(["game_complete", "game_start"]);
    expect(Array.from(dataLayer.at(-1)!)).toEqual(["consent", "update", {
      analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
    }]);
  });

  it("shows the banner with accept and reject actions when undecided", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    await waitFor(() => {
      expect(screen.getByText(messages.consentText)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: ACCEPT })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: REJECT })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: messages.consentPrivacyLink })).toHaveAttribute("href", PRIVACY_URL);
    expect(gaScripts()).toHaveLength(0);
  });

  it.each(["pt-BR", "en"] as const)("keeps equal-weight buttons and the plain-language ask in %s", async (locale) => {
    const copy = getMessages(locale);
    const names = [copy.consentReject, copy.consentAccept];
    render(<ConsentBanner locale={locale} ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    const region = await screen.findByRole("region", { name: copy.consentLabel });
    expect(region.querySelector(".consent-banner-text")?.textContent).toContain(copy.consentText);
    expect(region.querySelector(".consent-banner-text")?.textContent).not.toMatch(/Cloudflare/i);
    const buttons = Array.from(region.querySelectorAll("button"));
    expect(buttons.map((button) => button.textContent)).toEqual(names);
    expect(buttons.map((button) => button.className)).toEqual([buttons[0]!.className, buttons[0]!.className]);
    expect(buttons.every((button) => button.classList.contains("btn-secondary"))).toBe(true);
    expect(buttons.some((button) => button.classList.contains("btn-primary"))).toBe(false);
    expect(region.querySelector(".consent-banner-text a")).toHaveAttribute("href", PRIVACY_URL);
  });

  it("loads Google Analytics and stores the choice on accept", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    const accept = await screen.findByRole("button", { name: ACCEPT });
    fireEvent.click(accept);
    expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("accepted");
    await waitFor(() => {
      expect(gaScripts()).toHaveLength(1);
    });
    expect(gaScripts()[0]?.src).toContain(`id=${GA_ID}`);
    expect(screen.queryByText(messages.consentText)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: messages.consentPreferences })).not.toBeInTheDocument();
  });

  it("queues gtag commands as arguments objects, the only shape gtag.js reads", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const dataLayer = (window as unknown as { dataLayer: unknown[] }).dataLayer;
    expect(dataLayer.length).toBeGreaterThan(0);
    for (const entry of dataLayer) {
      expect(Array.isArray(entry)).toBe(false);
      expect(Object.prototype.toString.call(entry)).toBe("[object Arguments]");
    }
    expect(Array.from(dataLayer.at(-1) as ArrayLike<unknown>)).toEqual(["config", GA_ID]);
  });

  it("sets standard campaign fields only after consent to a short share link", async () => {
    window.history.replaceState({}, "", "?s=connections");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    expect(gaScripts()).toHaveLength(0);
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const layer = (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer;
    expect(Array.from(layer.at(-1)!)).toEqual(["config", GA_ID, {
      campaign_source: "share", campaign_medium: "social", campaign_name: "connections",
    }]);
    window.history.replaceState({}, "", "/");
  });

  it("does not send campaign fields when the visitor rejects a short share link", async () => {
    window.history.replaceState({}, "", "?s=quiz");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    fireEvent.click(await screen.findByRole("button", { name: REJECT }));
    expect(gaScripts()).toHaveLength(0);
    expect((window as unknown as { dataLayer?: unknown }).dataLayer).toBeUndefined();
    window.history.replaceState({}, "", "/");
  });

  it("keeps the campaign when the visitor accepts after staying on the page", async () => {
    window.history.replaceState({}, "", "/pt-br/conexoes/?s=connections");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    expect(gaScripts()).toHaveLength(0);
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const layer = (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer;
    expect(Array.from(layer.at(-1)!)).toEqual(["config", GA_ID, {
      campaign_source: "share", campaign_medium: "social", campaign_name: "connections",
    }]);
    window.history.replaceState({}, "", "/");
  });

  it("maps ?s=quiz on another game route to the quiz campaign", async () => {
    window.history.replaceState({}, "", "/pt-br/grade/?s=quiz");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const layer = (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer;
    expect(Array.from(layer.at(-1)!)).toEqual(["config", GA_ID, {
      campaign_source: "share", campaign_medium: "social", campaign_name: "quiz",
    }]);
    window.history.replaceState({}, "", "/");
  });

  it("shows the banner and honors a choice for the visit when localStorage throws", async () => {
    throwOnLocalStorage();
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    fireEvent.click(await screen.findByRole("button", { name: REJECT }));
    expect(screen.queryByText(messages.consentText)).not.toBeInTheDocument();
    expect(gaScripts()).toHaveLength(0);
  });

  it("stores rejection and never loads Google Analytics", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    const reject = await screen.findByRole("button", { name: REJECT });
    fireEvent.click(reject);
    expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("rejected");
    expect(gaScripts()).toHaveLength(0);
    expect(screen.queryByText(messages.consentText)).not.toBeInTheDocument();
  });

  it("skips the banner and loads analytics for a stored acceptance", async () => {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, "accepted");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    await waitFor(() => {
      expect(gaScripts()).toHaveLength(1);
    });
    expect(screen.queryByText(messages.consentText)).not.toBeInTheDocument();
  });

  it("lets a visitor revoke acceptance and disables future GA4 measurement", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    await waitFor(() => {
      expect(gaScripts()).toHaveLength(1);
    });
    await openPreferences();
    fireEvent.click(await screen.findByRole("button", { name: REJECT }));

    expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("rejected");
    expect((window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]).toBe(true);
    expect(screen.queryByText(messages.consentText)).not.toBeInTheDocument();
  });

  it("reenables GA4 when a visitor accepts again after revoking consent", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    await openPreferences();
    fireEvent.click(screen.getByRole("button", { name: REJECT }));
    await openPreferences();
    fireEvent.click(screen.getByRole("button", { name: ACCEPT }));

    expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("accepted");
    expect((window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]).toBe(false);
  });

  it("publishes its height while open and clears it after a choice", async () => {
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    const root = document.documentElement.style;
    await waitFor(() => {
      expect(root.getPropertyValue(CONSENT_BANNER_HEIGHT_VAR)).toMatch(/px$/);
    });

    fireEvent.click(screen.getByRole("button", { name: REJECT }));
    expect(root.getPropertyValue(CONSENT_BANNER_HEIGHT_VAR)).toBe("");
  });

  it("drops the height the static banner published when another tab chose before hydration", async () => {
    const root = document.documentElement.style;
    root.setProperty(CONSENT_BANNER_HEIGHT_VAR, "96px");
    window.localStorage.setItem(CONSENT_STORAGE_KEY, "rejected");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    await waitFor(() => expect(root.getPropertyValue(CONSENT_BANNER_HEIGHT_VAR)).toBe(""));
    expect(screen.queryByText(messages.consentText)).not.toBeInTheDocument();
  });

  it("marks the root while the banner is open, so the stylesheet shows it", async () => {
    const root = document.documentElement;
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    await waitFor(() => expect(root.hasAttribute(CONSENT_PENDING_ATTRIBUTE)).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: REJECT }));
    expect(root.hasAttribute(CONSENT_PENDING_ATTRIBUTE)).toBe(false);

    await openPreferences();
    expect(root.hasAttribute(CONSENT_PENDING_ATTRIBUTE)).toBe(true);
    expect(screen.getByRole("button", { name: ACCEPT })).toBeInTheDocument();

    await act(() => {
      localStorage.setItem(CONSENT_STORAGE_KEY, "accepted");
      window.dispatchEvent(new StorageEvent("storage", { key: CONSENT_STORAGE_KEY, newValue: "accepted" }));
    });
    expect(root.hasAttribute(CONSENT_PENDING_ATTRIBUTE)).toBe(false);
  });

  it("leaves the root unmarked for a stored choice", async () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, "rejected");
    render(<ConsentBanner locale="pt-BR" ga4Id={GA_ID} privacyUrl={PRIVACY_URL} />);
    await waitFor(() => expect(screen.queryByText(messages.consentText)).not.toBeInTheDocument());
    expect(document.documentElement.hasAttribute(CONSENT_PENDING_ATTRIBUTE)).toBe(false);
  });
});
