import { act, cleanup, fireEvent, render, within } from "@testing-library/preact";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapPilotGame, NEXT_GUARD_MS } from "./MapPilotGame";
import { formatMapDate, mapShareText, readableScheduleLocator, RESULT_GUARD_MS, wikidataRevisionUrl } from "./MapPilotResult";
import { mapPilotStorageKey } from "./map-pilot-save";
import { featureShape } from "./map-pilot-geometry";
import { MAP_ZOOM_QUERY } from "./useMapBox";
import { ZOOM_GUARD_MS } from "./map-pilot-zoom";
import {
  mapPilotCountries,
  mapPilotCountryLabel,
  mapPilotEvents,
  mapPilotFeatures,
  selectMapPilotRound,
  type MapPilotEvent,
} from "../../data/map-pilot";
import { setGameAnalyticsConsent } from "../../lib/game-analytics";
import { loadPlayerStats } from "../../lib/player-stats";

const DATE = "2026-09-24";
const round = selectMapPilotRound(mapPilotEvents, DATE);

// Next and the result buttons ignore activation for 300 ms after they
// appear; the tests move this clock instead of waiting.
let now = 1_000;
function advanceClock(ms = Math.max(NEXT_GUARD_MS, RESULT_GUARD_MS)) {
  now += ms;
}

// jsdom has no default action for Enter; a browser clicks the button unless
// a keydown handler cancels it.
function pressEnter(target: HTMLElement, repeat = false) {
  if (fireEvent.keyDown(target, { key: "Enter", code: "Enter", repeat })) fireEvent.click(target);
}

function label(iso: string, locale: "pt-BR" | "en" = "pt-BR"): string {
  return mapPilotCountryLabel(mapPilotCountries.find((country) => country.iso_3166_1 === iso)!, locale);
}

function wrongFor(event: MapPilotEvent): MapPilotEvent {
  return mapPilotEvents.find((candidate) => candidate.country_iso_3166_1 !== event.country_iso_3166_1)!;
}

function liveRegion(container: Element): HTMLElement {
  return container.querySelector(".game-actions-message") as HTMLElement;
}

type View = ReturnType<typeof render>;

function answerButton(view: View): HTMLElement {
  return view.queryByRole("button", { name: "Responder" })
    ?? view.getByRole("button", { name: "Answer" });
}

function answer(view: View, iso: string) {
  fireEvent.click(view.getByTestId(`answer-country-${iso}`));
  fireEvent.click(answerButton(view));
}

function next(view: View, name = "Próxima data") {
  advanceClock();
  fireEvent.click(view.getByRole("button", { name }));
}

/** Plays the whole round; `wrongAt` lists the dates answered wrong. */
function playRound(view: View, wrongAt: number[] = []) {
  for (const [index, event] of round.entries()) {
    answer(view, wrongAt.includes(index) ? wrongFor(event).country_iso_3166_1 : event.country_iso_3166_1);
    next(view, index === round.length - 1 ? "Ver resultado" : "Próxima data");
  }
}

function save(value: unknown, date = DATE) {
  localStorage.setItem(mapPilotStorageKey(date), JSON.stringify(value));
}

function stored(date = DATE): unknown {
  const raw = localStorage.getItem(mapPilotStorageKey(date));
  return raw === null ? null : JSON.parse(raw);
}

const eventIds = round.map((event) => event.event_mbid);
const rightAnswers = round.map((event) => event.map_feature_id);

beforeEach(() => {
  now = 1_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  localStorage.clear();
});

afterEach(() => {
  setGameAnalyticsConsent("", false);
  vi.unstubAllGlobals();
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("map pilot game", () => {
  it("shows a source-linked correct answer and finishes a complete round", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const { getByRole, getByText, queryByRole } = view;

    expect(getByRole("heading", { level: 2 }).textContent).toContain("Em qual país");
    expect(getByText("Pergunta 1 de 10")).toBeTruthy();

    for (const [index, event] of round.entries()) {
      answer(view, event.country_iso_3166_1);
      expect(view.container.querySelector(".game-actions.is-correct")).toHaveAttribute("data-feedback", "correct");
      expect(getByRole("status").textContent).toContain("Resposta correta.");
      const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".map-pilot-evidence a"));
      expect(links.map((link) => link.href)).toContain(event.source_url);
      expect(links.map((link) => link.href)).toContain(event.musicbrainz_event_url);
      next(view, index === round.length - 1 ? "Ver resultado" : "Próxima data");
    }

    const title = getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ });
    expect(title).toHaveAttribute("data-feedback", "result");
    expect(title).toHaveAccessibleDescription("10 de 10 certas.");
    expect(queryByRole("button", { name: "Próxima data" })).toBeNull();
  });

  it("reveals the right answer after an incorrect selection", () => {
    const [event] = round;
    const wrong = wrongFor(event!);
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    answer(view, wrong.country_iso_3166_1);
    const status = view.getByRole("status");
    expect(status.textContent).toContain("Essa não é a resposta.");
    expect(status.textContent).toContain("País correto");
    expect(status.textContent).toContain(label(event!.country_iso_3166_1));
    expect(status.textContent).toContain(`Sua resposta: ${label(wrong.country_iso_3166_1)}`);
    expect(view.container.querySelector(".game-actions")).toHaveClass("is-incorrect");
    expect(view.container.querySelector(".game-actions")).toHaveAttribute("data-feedback", "incorrect");
  });

  it("keeps the next action in the action bar and focuses it after an answer", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(view.getByRole("status").textContent).toContain("Escolha o país e toque em Responder.");
    answer(view, round[0]!.country_iso_3166_1);
    const nextButton = view.getByRole("button", { name: "Próxima data" });
    const status = view.getByRole("status");
    // The live region is the message, not the whole bar with its button.
    expect(status.classList.contains("game-actions-message")).toBe(true);
    expect(status.contains(nextButton)).toBe(false);
    expect(nextButton.closest(".game-actions")).toBe(status.closest(".game-actions"));
    expect(document.activeElement).toBe(nextButton);
    next(view);
    expect(view.getByRole("status").textContent).toContain("Escolha o país e toque em Responder.");
    expect(view.getByText("Pergunta 2 de 10")).toBeTruthy();
  });

  it("focuses the result title when the round ends", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    playRound(view);
    const title = view.getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ });
    expect(title.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(title);
    // The result sits in the action bar, and the live region stays mounted there.
    expect(title.closest(".game-actions")).toBe(liveRegion(view.container).closest(".game-actions"));
  });

  it("chooses the daily round after mount so the server HTML matches the first client render", async () => {
    const { findByText, getByRole } = render(<MapPilotGame locale="en" />);
    expect(await findByText("Question 1 of 10")).toBeTruthy();
    expect(getByRole("heading", { level: 2 }).textContent).toContain("Which country");
  });

  it("gives every map path the SVG fill-rule attribute", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const paths = Array.from(view.container.querySelectorAll("path.map-pilot-feature"));
    expect(paths.length).toBeGreaterThan(0);
    // SVG reads only the lowercase attribute; fillRule would be ignored.
    for (const path of paths) expect(path.getAttribute("fill-rule")).toBe("evenodd");
    expect(view.container.querySelector("[fillRule]")).toBeNull();
  });

  it("shows USA on the EN country button with the full accessible name", () => {
    const view = render(<MapPilotGame locale="en" seedDate={DATE} />);
    const usa = view.getByTestId("answer-country-US");
    expect(usa.textContent).toBe("USA");
    expect(usa.getAttribute("aria-label")).toBe("USA, United States of America");
    expect(usa.tagName).toBe("BUTTON");
  });

  it("keeps the schedule notice in the answer for screen readers", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    answer(view, wrongFor(round[0]!).country_iso_3166_1);
    const notice = view.container.querySelector(".map-pilot-evidence span") as HTMLElement;
    expect(notice).toBeTruthy();
    expect(view.getByRole("status").contains(notice)).toBe(true);
    expect(notice).toHaveTextContent("Agenda conferida em");
    expect(notice).toHaveTextContent("Estar na agenda oficial não confirma que o show aconteceu.");
  });

  it("selects from the map with Enter and answers only after Responder", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const path = view.container.querySelector(`path[aria-label="${label(round[0]!.country_iso_3166_1)}"]`) as SVGPathElement;
    expect(path.getAttribute("role")).toBe("button");
    expect(path.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(path, { key: "Enter" });
    expect(view.getByRole("status").textContent).toContain("Escolha o país e toque em Responder.");
    expect(path.getAttribute("aria-pressed")).toBe("true");
    expect(path.getAttribute("tabindex")).toBe("0");
    expect(stored()).toBeNull();
    fireEvent.click(answerButton(view));
    expect(view.getByRole("status").textContent).toContain("Resposta correta.");
    expect(path.getAttribute("tabindex")).toBe("-1");
  });
});

describe("map pilot next date guard", () => {
  it("ignores Next for 300 ms after the answer, so a double tap does not skip the verdict", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    answer(view, round[0]!.country_iso_3166_1);
    const nextButton = view.getByRole("button", { name: "Próxima data" });
    now += NEXT_GUARD_MS - 1;
    fireEvent.click(nextButton);
    expect(view.getByText("Pergunta 1 de 10")).toBeTruthy();
    now += 1;
    fireEvent.click(nextButton);
    expect(view.getByText("Pergunta 2 de 10")).toBeTruthy();
  });

  it("ignores a held Enter on Next and advances on a new press", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    answer(view, round[0]!.country_iso_3166_1);
    advanceClock();
    const nextButton = view.getByRole("button", { name: "Próxima data" });
    pressEnter(nextButton, true);
    expect(view.getByText("Pergunta 1 de 10")).toBeTruthy();
    pressEnter(nextButton);
    expect(view.getByText("Pergunta 2 de 10")).toBeTruthy();
  });
});

describe("map pilot country list and select", () => {
  it("lists the countries in alphabetical order of the page's language", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const names = Array.from(view.container.querySelectorAll(".map-pilot-country")).map((button) => button.textContent);
    expect(names).toEqual([...names].toSorted((a, b) => a.localeCompare(b, "pt-BR")));
    const options = Array.from(view.container.querySelectorAll(".map-pilot-select option")).slice(1).map((option) => option.textContent);
    expect(options).toEqual(names);
    expect(view.getByRole("group", { name: "Países desta rodada" })).toBeTruthy();
  });

  it("answers from the select only after Answer is pressed", () => {
    const view = render(<MapPilotGame locale="en" seedDate={DATE} />);
    const select = view.getByRole("combobox", { name: "Countries in this round" }) as HTMLSelectElement;
    const submit = view.getByRole("button", { name: "Answer" });
    expect(select.value).toBe("");
    expect(submit).toHaveAttribute("aria-disabled", "true");
    const wrong = wrongFor(round[0]!);
    fireEvent.change(select, { target: { value: wrong.map_feature_id } });
    expect(view.getByRole("status").textContent).toContain("Pick the country, then press Answer.");
    expect(submit).not.toHaveAttribute("aria-disabled");
    fireEvent.click(submit);
    expect(view.getByRole("status").textContent).toContain(`Your answer: ${label(wrong.country_iso_3166_1, "en")}`);
    expect(view.queryByRole("combobox")).toBeNull();
    const nextButton = view.getByRole("button", { name: "Next date" });
    expect(document.activeElement).toBe(nextButton);
    // Next takes Answer's place, so the second tap of a double tap is ignored.
    fireEvent.click(nextButton);
    expect(view.getByText("Question 1 of 10")).toBeTruthy();
  });

  it("clears the select for the next date", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const select = view.getByRole("combobox") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: round[0]!.map_feature_id } });
    fireEvent.click(view.getByRole("button", { name: "Responder" }));
    next(view);
    expect((view.getByRole("combobox") as HTMLSelectElement).value).toBe("");
    expect(view.getByRole("button", { name: "Responder" })).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps Answer focusable and says to pick a country when none is chosen", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const submit = view.getByRole("button", { name: "Responder" });
    // aria-disabled, not disabled: Tab still reaches it and it can explain itself.
    expect(submit).not.toBeDisabled();
    expect(submit).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(submit);
    expect(view.getByRole("status")).toHaveTextContent("Escolha um país primeiro.");
    expect(view.getByText("Pergunta 1 de 10")).toBeTruthy();
    expect(stored()).toBeNull();
    // Picking a country brings the instructions back.
    fireEvent.change(view.getByRole("combobox"), { target: { value: round[0]!.map_feature_id } });
    expect(view.getByRole("status")).toHaveTextContent("Escolha o país e toque em Responder.");
  });

  it("says to pick a country in English and on Enter in the empty select", () => {
    const view = render(<MapPilotGame locale="en" seedDate={DATE} />);
    const form = view.container.querySelector(".map-pilot-pick") as HTMLFormElement;
    fireEvent.submit(form);
    expect(view.getByRole("status")).toHaveTextContent("Pick a country first.");
  });

  it("selects from the list without consuming an attempt until Responder", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const wrong = wrongFor(round[0]!);
    fireEvent.click(view.getByTestId(`answer-country-${wrong.country_iso_3166_1}`));
    expect(view.getByRole("status").textContent).toContain("Escolha o país e toque em Responder.");
    expect(view.getByTestId(`answer-country-${wrong.country_iso_3166_1}`)).toHaveClass("is-selected");
    expect(view.getByTestId(`answer-country-${wrong.country_iso_3166_1}`)).toBeEnabled();
    expect(stored()).toBeNull();
    expect(view.getByText("Pergunta 1 de 10")).toBeTruthy();
  });

  it("keeps map and list on the same pending selection and allows a swap before submit", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const first = wrongFor(round[0]!);
    const second = round[0]!;
    fireEvent.click(view.getByTestId(`answer-country-${first.country_iso_3166_1}`));
    const firstPath = view.container.querySelector(`path[aria-label="${label(first.country_iso_3166_1)}"]`) as SVGPathElement;
    expect(firstPath.getAttribute("aria-pressed")).toBe("true");
    expect((view.getByRole("combobox") as HTMLSelectElement).value).toBe(first.map_feature_id);

    fireEvent.click(view.getByTestId(`answer-country-${second.country_iso_3166_1}`));
    expect(view.getByTestId(`answer-country-${first.country_iso_3166_1}`)).not.toHaveClass("is-selected");
    expect(view.getByTestId(`answer-country-${second.country_iso_3166_1}`)).toHaveClass("is-selected");
    expect((view.getByRole("combobox") as HTMLSelectElement).value).toBe(second.map_feature_id);
    const secondPath = view.container.querySelector(`path[aria-label="${label(second.country_iso_3166_1)}"]`) as SVGPathElement;
    expect(secondPath.getAttribute("aria-pressed")).toBe("true");
    expect(stored()).toBeNull();

    fireEvent.click(answerButton(view));
    expect(view.getByRole("status").textContent).toContain("Resposta correta.");
    expect(view.getByTestId(`answer-country-${second.country_iso_3166_1}`)).toBeDisabled();
    expect(view.queryByRole("button", { name: "Responder" })).toBeNull();
  });

  it("lists Singapore for keyboard and select access", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(view.getByTestId("answer-country-SG")).toHaveTextContent("Singapura");
    expect(view.getByRole("heading", { name: "Países desta rodada" })).toBeTruthy();
    const select = view.getByRole("combobox") as HTMLSelectElement;
    const singapore = Array.from(select.options).find((option) => option.value && option.textContent === "Singapura");
    expect(singapore).toBeTruthy();
    fireEvent.change(select, { target: { value: singapore!.value } });
    expect(view.getByTestId("answer-country-SG")).toHaveClass("is-selected");
    expect(stored()).toBeNull();
  });
});

// A 360px phone: the map box is 300x180, so the whole map is drawn at
// 0.25px per unit with 30px of sea above and below it.
const PHONE_MAP = { left: 20, top: 400, width: 300, height: 180 };
// A 1440px screen: the map beside the list, at 0.54px per unit.
const DESKTOP_MAP = { left: 100, top: 200, width: 644, height: 258 };

type MapBox = typeof PHONE_MAP;

/** Whether the narrow layout's media query matches; a change reaches the listeners like a rotation. */
const layout = {
  narrow: true,
  listeners: new Set<() => void>(),
  async set(narrow: boolean) {
    this.narrow = narrow;
    await act(() => this.listeners.forEach((listener) => listener()));
  },
};

function measuredMap(map: MapBox, narrow: boolean) {
  layout.narrow = narrow;
  layout.listeners.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === MAP_ZOOM_QUERY && layout.narrow;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => layout.listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => layout.listeners.delete(listener),
  }));
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  const measure = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (!this.classList.contains("map-pilot-world-map")) return measure.call(this);
    const { left, top, width, height } = map;
    return { left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) };
  });
}

function narrowScreen() {
  measuredMap(PHONE_MAP, true);
}

/** A finger or a mouse: pointerdown, then a click that counts one press. */
function tap(element: Element, init: MouseEventInit = {}) {
  fireEvent.pointerDown(element, init);
  fireEvent.click(element, { detail: 1, ...init });
}

/** The client point of a map point on the whole map of PHONE_MAP. */
function phonePoint(x: number, y: number) {
  return { clientX: PHONE_MAP.left + x * 0.25, clientY: PHONE_MAP.top + 30 + (y - 20) * 0.25 };
}

function viewCenter(view: View) {
  const [x, y, width, height] = worldMap(view).getAttribute("viewBox")!.split(" ").map(Number);
  return { x: x! + width! / 2, y: y! + height! / 2 };
}

function anchorOf(featureId: string) {
  return featureShape(mapPilotFeatures.find((candidate) => candidate.id === featureId)!.path).anchor;
}

function countryPath(view: View, name: string): SVGPathElement {
  return view.container.querySelector(`path[aria-label="${name}"]`) as SVGPathElement;
}

function worldMap(view: View): SVGSVGElement {
  return view.container.querySelector(".map-pilot-world-map") as SVGSVGElement;
}

/** A tap on the whole map at a map point. */
function tapWorld(view: View, x: number, y: number) {
  tap(worldMap(view), phonePoint(x, y));
}

function target(view: View, featureId: string): SVGCircleElement | null {
  return view.container.querySelector(`.map-pilot-target[data-feature="${featureId}"]`);
}

function looksSelected(view: View): Element[] {
  return Array.from(view.container.querySelectorAll(".map-pilot-world-map .is-selected, .map-pilot-world-map [aria-pressed='true']"));
}

describe("map pilot zoom on narrow screens", () => {
  beforeEach(narrowScreen);

  it("zooms on the first tap without selecting, then selects Singapore from its 44px target", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(view.getByText("Toque no mapa para aproximar")).toHaveAttribute("aria-hidden", "true");
    // Too small to see on the whole map: a dot that does not take the tap.
    const dot = target(view, "SGP")!;
    expect(dot).toHaveClass("is-marked");
    expect(dot).not.toHaveClass("is-pickable");

    const singapore = countryPath(view, "Singapura");
    tap(singapore, { clientX: PHONE_MAP.left + 946 * 0.25, clientY: PHONE_MAP.top + 30 + (295.5 - 20) * 0.25 });
    expect(singapore.getAttribute("aria-pressed")).toBe("false");
    expect((view.getByRole("combobox") as HTMLSelectElement).value).toBe("");
    const [x, y, width, height] = worldMap(view).getAttribute("viewBox")!.split(" ").map(Number);
    expect(width).toBeCloseTo(PHONE_MAP.width / 2);
    expect(height).toBeCloseTo(PHONE_MAP.height / 2);
    expect(946).toBeGreaterThan(x!);
    expect(946).toBeLessThan(x! + width!);
    expect(295.5).toBeGreaterThan(y!);
    expect(295.5).toBeLessThan(y! + height!);

    const zoomedTarget = target(view, "SGP")!;
    // 22px at 2px per unit: a 44px circle around the island.
    expect(Number(zoomedTarget.getAttribute("r"))).toBeCloseTo(11);
    expect(zoomedTarget).toHaveClass("is-marked", "is-pickable");
    expect(zoomedTarget).toHaveAttribute("aria-hidden", "true");
    advanceClock(ZOOM_GUARD_MS);
    tap(zoomedTarget);
    expect(singapore.getAttribute("aria-pressed")).toBe("true");
    expect(zoomedTarget).toHaveClass("is-selected");
    expect((view.getByRole("combobox") as HTMLSelectElement).value).toBe("SGP");
    expect(stored()).toBeNull();
  });

  it("keeps the targets of large countries invisible in the zoomed map", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    tapWorld(view, 600, 150);
    expect(target(view, "FRA")).toHaveClass("is-pickable");
    expect(target(view, "FRA")).not.toHaveClass("is-marked");
  });

  it("returns to the whole map with Mapa inteiro and starts every date there", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    tapWorld(view, 1026, 178);
    fireEvent.click(view.getByRole("button", { name: "Mapa inteiro" }));
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(view.queryByRole("button", { name: "Mapa inteiro" })).toBeNull();

    tapWorld(view, 1026, 178);
    advanceClock(ZOOM_GUARD_MS);
    // In the zoomed map every country of the round has a target, even out of view.
    tap(target(view, round[0]!.map_feature_id)!);
    fireEvent.click(answerButton(view));
    next(view);
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
  });

  it("leaves no country looking selected on the next date", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const wrong = wrongFor(round[0]!).map_feature_id;
    // Zoom on the wrong country, pick it from its target and answer.
    const feature = mapPilotFeatures.find((candidate) => candidate.id === wrong)!;
    const { x, y } = featureShape(feature.path).anchor;
    tapWorld(view, x, y);
    advanceClock(ZOOM_GUARD_MS);
    tap(target(view, wrong)!);
    expect(looksSelected(view).length).toBeGreaterThan(0);
    fireEvent.click(answerButton(view));
    next(view);
    expect(looksSelected(view)).toEqual([]);
  });

  it("selects with Enter on a narrow screen without zooming", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const path = view.container.querySelector(`path[aria-label="Taiwan"]`) as SVGPathElement;
    fireEvent.keyDown(path, { key: "Enter" });
    expect(path.getAttribute("aria-pressed")).toBe("true");
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
  });

  it("selects on a click with no pointer, as from a screen reader or voice control", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const taiwan = countryPath(view, "Taiwan");
    // NVDA and JAWS in browse mode, a double tap in VoiceOver or TalkBack, and
    // Voice Control click with no pointerdown and a click count of 0.
    fireEvent.click(taiwan);
    expect(taiwan.getAttribute("aria-pressed")).toBe("true");
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(view.queryByRole("button", { name: "Mapa inteiro" })).toBeNull();

    // A pointerdown left over from a scroll does not turn such a click into a zoom.
    const korea = countryPath(view, "Coreia do Sul");
    fireEvent.pointerDown(worldMap(view));
    fireEvent.click(korea, { detail: 0 });
    expect(korea.getAttribute("aria-pressed")).toBe("true");
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
  });

  it("zooms where the finger went down, not where the browser moved the click", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const luzon = anchorOf("PHL");
    const taiwan = anchorOf("TWN");
    // Chrome moves the click of a tap on the sea onto the nearest clickable shape.
    fireEvent.pointerDown(worldMap(view), phonePoint(luzon.x, luzon.y));
    fireEvent.click(countryPath(view, "Taiwan"), { detail: 1, ...phonePoint(taiwan.x, taiwan.y) });
    expect(viewCenter(view).x).toBeCloseTo(luzon.x, 0);
    expect(viewCenter(view).y).toBeCloseTo(luzon.y, 0);
  });

  it("ignores a pick for 300 ms after the zoom, so a double tap picks nothing", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const { x, y } = anchorOf("SGP");
    tapWorld(view, x, y);
    tap(target(view, "SGP")!);
    expect(looksSelected(view)).toEqual([]);
    advanceClock(ZOOM_GUARD_MS);
    tap(target(view, "SGP")!);
    expect(countryPath(view, "Singapura").getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the zoom cursor, not the pick, on countries while the first tap only zooms", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const france = countryPath(view, "França");
    expect(worldMap(view)).toHaveClass("is-zoomable");
    expect(france).toHaveClass("is-focusable");
    expect(france).not.toHaveClass("is-pickable");
    const { x, y } = anchorOf("FRA");
    tapWorld(view, x, y);
    expect(worldMap(view)).not.toHaveClass("is-zoomable");
    expect(france).toHaveClass("is-focusable", "is-pickable");
  });

  it("moves focus to the map when Mapa inteiro closes the zoom", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    tapWorld(view, 600, 150);
    const zoomOut = view.getByRole("button", { name: "Mapa inteiro" });
    zoomOut.focus();
    fireEvent.click(zoomOut);
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(worldMap(view)).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(worldMap(view));
  });

  it("goes back to the whole map when Tab reaches a country out of the zoomed view", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const { x, y } = anchorOf("FRA");
    tapWorld(view, x, y);
    const zoomed = worldMap(view).getAttribute("viewBox");
    fireEvent.focus(countryPath(view, "França"));
    expect(worldMap(view).getAttribute("viewBox")).toBe(zoomed);
    fireEvent.focus(countryPath(view, label("JP")));
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
  });

  it("keeps the zoom when a tap focuses a country out of view before its click", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const { x, y } = anchorOf("FRA");
    tapWorld(view, x, y);
    const zoomed = worldMap(view).getAttribute("viewBox");
    fireEvent.pointerDown(worldMap(view));
    fireEvent.focus(countryPath(view, label("JP")));
    expect(worldMap(view).getAttribute("viewBox")).toBe(zoomed);
  });

  it("goes back to the whole map when the answer is out of the zoomed view", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const answer = anchorOf(round[0]!.map_feature_id);
    // Zoom on the other side of the world from the answer, then answer from the select.
    tapWorld(view, answer.x > 600 ? 150 : 1050, 150);
    expect(worldMap(view).getAttribute("viewBox")).not.toBe("0 20 1200 480");
    fireEvent.change(view.getByRole("combobox"), { target: { value: wrongFor(round[0]!).map_feature_id } });
    fireEvent.click(answerButton(view));
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(view.queryByRole("button", { name: "Mapa inteiro" })).toBeNull();

    // After the answer the map zooms again, and stays zoomed.
    tapWorld(view, answer.x > 600 ? 150 : 1050, 150);
    expect(worldMap(view).getAttribute("viewBox")).not.toBe("0 20 1200 480");
  });

  it("keeps the zoom when the answer is in the zoomed view", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const answer = anchorOf(round[0]!.map_feature_id);
    tapWorld(view, answer.x, answer.y);
    const zoomed = worldMap(view).getAttribute("viewBox");
    fireEvent.change(view.getByRole("combobox"), { target: { value: round[0]!.map_feature_id } });
    fireEvent.click(answerButton(view));
    expect(worldMap(view).getAttribute("viewBox")).toBe(zoomed);
  });

  it("drops the zoom when the screen turns wide, and does not bring it back", async () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    tapWorld(view, 600, 150);
    expect(view.getByRole("button", { name: "Mapa inteiro" })).toBeTruthy();
    await layout.set(false);
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(view.queryByRole("button", { name: "Mapa inteiro" })).toBeNull();
    // Wide: a tap on the map selects.
    tap(countryPath(view, "França"));
    expect(countryPath(view, "França").getAttribute("aria-pressed")).toBe("true");
    await layout.set(true);
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(view.getByText("Toque no mapa para aproximar")).toBeTruthy();
  });

  it("marks the wrong answer apart from the correct country", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const wrong = wrongFor(round[0]!);
    fireEvent.change(view.getByRole("combobox"), { target: { value: wrong.map_feature_id } });
    fireEvent.click(answerButton(view));
    const picked = countryPath(view, label(wrong.country_iso_3166_1));
    const correct = countryPath(view, label(round[0]!.country_iso_3166_1));
    expect(picked).toHaveClass("is-selected", "is-wrong");
    expect(picked).not.toHaveClass("is-answer");
    expect(correct).toHaveClass("is-answer");
    expect(correct).not.toHaveClass("is-wrong");
  });
});

describe("map pilot on wide screens", () => {
  beforeEach(() => measuredMap(DESKTOP_MAP, false));

  it("selects Singapore from its 10px dot with a click, without zooming", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(worldMap(view)).not.toHaveClass("is-zoomable");
    expect(view.queryByText("Toque no mapa para aproximar")).toBeNull();
    const dot = target(view, "SGP")!;
    // 5px at 0.54px per unit: a 10px dot.
    expect(Number(dot.getAttribute("r")) * (DESKTOP_MAP.width / 1200)).toBeCloseTo(5);
    expect(dot).toHaveClass("is-marked", "is-pickable");
    tap(dot);
    expect(countryPath(view, "Singapura").getAttribute("aria-pressed")).toBe("true");
    expect(dot).toHaveClass("is-selected");
    expect(worldMap(view).getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(view.queryByRole("button", { name: "Mapa inteiro" })).toBeNull();
  });

  it("selects a large country with a click on its shape", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    // Large countries get no dot: the shape itself takes the click.
    expect(target(view, "FRA")).not.toHaveClass("is-pickable");
    tap(countryPath(view, "França"));
    expect(countryPath(view, "França").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("map pilot action bar", () => {
  function barButtons(view: View): string[] {
    const bar = view.container.querySelector(".map-pilot-actions") as HTMLElement;
    return Array.from(bar.querySelectorAll("button")).map((button) => button.textContent.trim());
  }

  it("shows Answer and Desistir before the answer and only Next after it", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(barButtons(view)).toEqual(["Responder", "Desistir"]);
    answer(view, round[0]!.country_iso_3166_1);
    expect(barButtons(view)).toEqual(["Próxima data"]);
    next(view);
    expect(barButtons(view)).toEqual(["Responder", "Desistir"]);
  });

  it("shows only See result after the last answer, in English too", () => {
    save({ events: eventIds, answers: rightAnswers.slice(0, -1), index: round.length - 1 });
    const view = render(<MapPilotGame locale="en" seedDate={DATE} />);
    expect(barButtons(view)).toEqual(["Answer", "Give up"]);
    answer(view, round.at(-1)!.country_iso_3166_1);
    expect(barButtons(view)).toEqual(["See result"]);
  });
});

describe("map pilot saved progress", () => {
  it("preserves give-up on the last date and reload", () => {
    save({ events: eventIds, answers: rightAnswers.slice(0, -1), index: round.length - 1 });
    const first = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    fireEvent.click(first.getByRole("button", { name: "Desistir" }));
    fireEvent.click(first.getByRole("button", { name: "Sim, desistir" }));
    expect(stored()).toMatchObject({ gaveUp: true, index: round.length });
    first.unmount();
    const second = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(second.getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ })).toBeTruthy();
    expect(stored()).toMatchObject({ gaveUp: true });
    expect(second.getByRole("button", { name: "Ver fonte" })).toHaveAttribute("aria-expanded", "false");
  });

  it("measures completion after resuming the final answered date without another start", () => {
    const gtag = vi.fn<NonNullable<Window["gtag"]>>();
    vi.stubGlobal("gtag", gtag);
    setGameAnalyticsConsent("G-TEST", true);
    save({ events: eventIds, answers: rightAnswers, index: round.length - 1 });
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(gtag).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole("button", { name: "Ver resultado" }));
    expect(view.getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ })).toBeTruthy();
    expect(gtag.mock.calls.map((call) => call[1])).toEqual(["game_complete"]);
    expect(gtag.mock.calls[0]![2]).toMatchObject({ game: "map", daily: "yes", outcome: "win" });
    expect(gtag.mock.calls[0]![2]).not.toHaveProperty("days_since_last");
    expect(gtag.mock.calls[0]![2]).not.toHaveProperty("streak_bucket");
    view.unmount();
    render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(gtag.mock.calls.map((call) => call[1])).toEqual(["game_complete"]);
  });

  it("measures a loss", () => {
    const gtag = vi.fn<NonNullable<Window["gtag"]>>();
    vi.stubGlobal("gtag", gtag);
    setGameAnalyticsConsent("G-TEST", true);
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    playRound(view, round.map((_, index) => index));
    expect(gtag.mock.calls.map((call) => call[1])).toEqual(["game_start", "game_complete"]);
    expect(gtag.mock.calls[1]![2]).toMatchObject({ daily: "yes", outcome: "loss" });
  });

  it("keeps a replay saved before Play again was removed as free play", () => {
    const gtag = vi.fn<NonNullable<Window["gtag"]>>();
    vi.stubGlobal("gtag", gtag);
    setGameAnalyticsConsent("G-TEST", true);
    localStorage.setItem(mapPilotStorageKey(DATE), JSON.stringify({ events: eventIds, answers: [], index: 0, replay: true }));

    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    fireEvent.click(view.getByRole("button", { name: "Desistir" }));
    fireEvent.click(view.getByRole("button", { name: "Sim, desistir" }));
    expect(gtag.mock.calls.at(-2)![2]).toMatchObject({ daily: "no" });
    expect(gtag.mock.calls.at(-1)![2]).toMatchObject({ daily: "no", outcome: "give_up" });
  });

  it("does not save an untouched round", () => {
    render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(stored()).toBeNull();
  });

  it("keeps the result after giving up before the first answer and reloading", () => {
    const first = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    fireEvent.click(first.getByRole("button", { name: "Desistir" }));
    fireEvent.click(first.getByRole("button", { name: "Sim, desistir" }));
    expect(first.getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ })).toBeTruthy();
    expect(stored()).toEqual({ events: eventIds, answers: [], index: round.length, gaveUp: true });
    first.unmount();

    const second = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(second.getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ })).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
  });

  it("saves the events, the answers and the date on screen after each step", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const wrong = wrongFor(round[0]!);
    answer(view, wrong.country_iso_3166_1);
    expect(stored()).toEqual({ events: eventIds, answers: [wrong.map_feature_id], index: 0 });
    next(view);
    expect(stored()).toEqual({ events: eventIds, answers: [wrong.map_feature_id], index: 1 });
  });

  it("resumes an answered date without moving focus", () => {
    save({ events: eventIds, answers: rightAnswers.slice(0, 3), index: 2 });
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(view.getByText("Pergunta 3 de 10")).toBeTruthy();
    expect(view.getByRole("status").textContent).toContain("Resposta correta.");
    expect(document.activeElement).toBe(document.body);
    // A restored answer has no double tap to guard against.
    fireEvent.click(view.getByRole("button", { name: "Próxima data" }));
    expect(view.getByText("Pergunta 4 de 10")).toBeTruthy();
  });

  it("resumes an unanswered date", () => {
    save({ events: eventIds, answers: rightAnswers.slice(0, 4), index: 4 });
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(view.getByText("Pergunta 5 de 10")).toBeTruthy();
    expect(view.getByRole("status").textContent).toContain("Escolha o país e toque em Responder.");
    expect(view.getByTestId(`answer-country-${round[4]!.country_iso_3166_1}`)).toBeEnabled();
  });

  it("does not keep a pending selection across reload", () => {
    const first = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    fireEvent.click(first.getByTestId(`answer-country-${round[0]!.country_iso_3166_1}`));
    expect(first.getByTestId(`answer-country-${round[0]!.country_iso_3166_1}`)).toHaveClass("is-selected");
    expect(stored()).toBeNull();
    first.unmount();

    const second = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(second.getByRole("status").textContent).toContain("Escolha o país e toque em Responder.");
    expect(second.getByTestId(`answer-country-${round[0]!.country_iso_3166_1}`)).not.toHaveClass("is-selected");
    expect(answerButton(second)).toHaveAttribute("aria-disabled", "true");
  });

  it("restores a finished round's result without taking focus", () => {
    const answers = [...rightAnswers];
    answers[1] = wrongFor(round[1]!).map_feature_id;
    save({ events: eventIds, answers, index: 10 });
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    const title = view.getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ });
    expect(title).toHaveAccessibleDescription("9 de 10 certas.");
    expect(document.activeElement).toBe(document.body);
  });

  it("records a won round once in the map statistics, even after a reload", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    playRound(view);
    const { games, overall } = loadPlayerStats();
    expect(games.map).toMatchObject({ played: 1, won: 1, currentStreak: 1, lastPlayedDate: DATE });
    expect(overall).toMatchObject({ played: 1, won: 1 });
    view.unmount();
    render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(loadPlayerStats().games.map.played).toBe(1);
  });

  it("records a lost round and a give-up as played without a win", () => {
    const lost = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    playRound(lost, round.map((_, index) => index));
    expect(loadPlayerStats().games.map).toMatchObject({ played: 1, won: 0, currentStreak: 0 });
    lost.unmount();
    localStorage.clear();

    const gaveUp = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    fireEvent.click(gaveUp.getByRole("button", { name: "Desistir" }));
    fireEvent.click(gaveUp.getByRole("button", { name: "Sim, desistir" }));
    expect(loadPlayerStats().games.map).toMatchObject({ played: 1, won: 0 });
  });

  it("does not count an unfinished round or a replay saved before Play again was removed", () => {
    save({ events: eventIds, answers: rightAnswers.slice(0, 3), index: 3 });
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(loadPlayerStats().games.map.played).toBe(0);
    view.unmount();

    save({ events: eventIds, answers: rightAnswers, index: 10, replay: true });
    render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(loadPlayerStats().games.map.played).toBe(0);
  });

  const invalid: Array<[string, () => void]> = [
    ["malformed JSON", () => localStorage.setItem(mapPilotStorageKey(DATE), "{")],
    ["an array", () => save([])],
    ["an invalid give-up flag", () => save({ events: eventIds, answers: [], index: round.length, gaveUp: "yes" })],
    ["give-up before the result", () => save({ events: eventIds, answers: [], index: 0, gaveUp: true })],
    ["events of another round", () => save({ events: [...eventIds].toReversed(), answers: [], index: 0 })],
    ["fewer events", () => save({ events: eventIds.slice(1), answers: [], index: 0 })],
    ["a feature outside the countries", () => save({ events: eventIds, answers: ["ATA"], index: 1 })],
    ["a non-string answer", () => save({ events: eventIds, answers: [3], index: 1 })],
    ["answers ahead of the date", () => save({ events: eventIds, answers: rightAnswers.slice(0, 3), index: 1 })],
    ["answers behind the date", () => save({ events: eventIds, answers: rightAnswers.slice(0, 1), index: 3 })],
    ["an index past the round", () => save({ events: eventIds, answers: rightAnswers, index: 11 })],
    ["a fractional index", () => save({ events: eventIds, answers: rightAnswers.slice(0, 2), index: 1.5 })],
  ];
  for (const [name, write] of invalid) {
    it(`drops a save with ${name}`, () => {
      write();
      const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
      expect(view.getByText("Pergunta 1 de 10")).toBeTruthy();
      expect(view.getByRole("status").textContent).toContain("Escolha o país e toque em Responder.");
    });
  }

  it("keeps each day's round under its own key", () => {
    save({ events: eventIds, answers: rightAnswers, index: 10 }, "2026-09-23");
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(view.getByText("Pergunta 1 de 10")).toBeTruthy();
  });

  it("removes the saves of other days and keeps other keys", () => {
    save({ events: eventIds, answers: rightAnswers.slice(0, 2), index: 2 });
    save({ events: eventIds, answers: rightAnswers, index: 10 }, "2026-09-23");
    save({ events: [], answers: [], index: 0 }, "2025-01-01");
    localStorage.setItem("kpop-map-settings", "keep");
    localStorage.setItem("other-key", "keep");
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(view.getByText("Pergunta 3 de 10")).toBeTruthy();
    expect(stored("2026-09-23")).toBeNull();
    expect(stored("2025-01-01")).toBeNull();
    expect(stored()).toEqual({ events: eventIds, answers: rightAnswers.slice(0, 2), index: 2 });
    expect(localStorage.getItem("kpop-map-settings")).toBe("keep");
    expect(localStorage.getItem("other-key")).toBe("keep");
  });

  it("still loads when storage throws", () => {
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("blocked");
    });
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect(view.getByText("Pergunta 1 de 10")).toBeTruthy();
  });
});

describe("map pilot round date", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function roundDateAt(iso: string): Promise<string> {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
    const view = render(<MapPilotGame locale="pt-BR" />);
    await view.findByText("Pergunta 1 de 10");
    answer(view, round[0]!.country_iso_3166_1);
    const key = Object.keys(localStorage).find((name) => name.startsWith("kpop-map-"))!;
    cleanup();
    localStorage.clear();
    return key.slice("kpop-map-".length);
  }

  it("turns the day at midnight in Sao Paulo, like the other daily games", async () => {
    expect(await roundDateAt("2026-09-26T02:30:00Z")).toBe("2026-09-25");
    expect(await roundDateAt("2026-09-26T03:30:00Z")).toBe("2026-09-26");
  });
});

describe("map pilot result", () => {
  const original = {
    share: Object.getOwnPropertyDescriptor(navigator, "share"),
    clipboard: Object.getOwnPropertyDescriptor(navigator, "clipboard"),
  };

  function setNavigator(key: "share" | "clipboard", value: unknown) {
    Object.defineProperty(navigator, key, { configurable: true, value });
  }

  beforeEach(() => {
    setNavigator("share", undefined);
  });

  afterEach(() => {
    for (const key of ["share", "clipboard"] as const) {
      const descriptor = original[key];
      if (descriptor) Object.defineProperty(navigator, key, descriptor);
      else Reflect.deleteProperty(navigator, key);
    }
  });

  const oneWrong = rightAnswers.map((id, i) => (i === 1 ? wrongFor(round[1]!).map_feature_id : id));

  function finished() {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    playRound(view, [1]);
    return view;
  }

  async function share(view: View) {
    advanceClock();
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: /^(Compartilhar|Copiar) resultado$/ }));
    });
  }

  const PT_URL = "https://kpopquiz.online/pt-br/mapa/?s=map";
  const EN_URL = "https://kpopquiz.online/en/map/?s=map";

  it("builds a short share text with the round date and the game link", () => {
    // Snapshots of the numbered header use the first published map day.
    expect(mapShareText("2026-09-25", round, oneWrong, "pt-BR")).toBe(
      `K-pop Quiz #1 · Mapa\n9/10 datas certas\n🟩⬛${"🟩".repeat(8)}\n${PT_URL}`,
    );
    expect(mapShareText("2026-09-25", round, rightAnswers, "en")).toBe(
      `K-pop Quiz #1 · Map\n10/10 dates right\n${"🟩".repeat(10)}\n${EN_URL}`,
    );
    expect(mapShareText(DATE, round, rightAnswers, "pt-BR")).toMatch(
      /^K-pop Quiz · Mapa\n/,
    );
  });

  it("marks wrong dates with a black square, like Adivinhe", () => {
    const allWrong = round.map((event) => wrongFor(event).map_feature_id);
    const text = mapShareText(DATE, round, allWrong, "en");
    expect(text.split("\n")[2]).toBe("⬛".repeat(10));
    expect(text).not.toContain("🟥");
  });

  it("links the Wikidata revision of the checked item by QID", () => {
    expect(wikidataRevisionUrl({ country_check_wikidata_id: "Q50435", country_check_wikidata_revid: 123 })).toBe(
      "https://www.wikidata.org/w/index.php?title=Q50435&oldid=123",
    );
  });

  it("formats the short schedule-check date in pt-BR and en", () => {
    expect(formatMapDate("2026-11-01", "pt-BR", "short")).toBe("1 de nov. de 2026");
    expect(formatMapDate("2026-11-01", "en", "short")).toBe("1 Nov 2026");
  });

  it("uses the share sheet first and does not copy", async () => {
    const shareFn = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("share", shareFn);
    setNavigator("clipboard", { writeText });
    const view = finished();
    await share(view);
    expect(shareFn).toHaveBeenCalledWith({
      text: `K-pop Quiz · Mapa\n9/10 datas certas\n🟩⬛${"🟩".repeat(8)}\n${PT_URL}`,
    });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("treats a closed share sheet as no error", async () => {
    setNavigator("share", vi.fn().mockRejectedValue(Object.assign(new Error("closed"), { name: "AbortError" })));
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const view = finished();
    await share(view);
    expect(writeText).not.toHaveBeenCalled();
    expect(view.container.querySelector("textarea")).toBeNull();
    expect(liveRegion(view.container)).toBeEmptyDOMElement();
  });

  it("copies the result when there is no share sheet and announces it", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const view = finished();
    await share(view);
    expect(writeText).toHaveBeenCalledWith(mapShareText(DATE, round, oneWrong, "pt-BR"));
    expect(liveRegion(view.container)).toHaveTextContent("Resultado copiado.");
    expect(view.getByRole("button", { name: "Resultado copiado." })).toBeTruthy();
  });

  it("shows the text to copy by hand when the clipboard refuses", async () => {
    setNavigator("clipboard", { writeText: vi.fn<Clipboard["writeText"]>().mockRejectedValue(new Error("denied")) });
    const view = finished();
    await share(view);
    const failed = "Não deu para copiar. Selecione o texto abaixo e copie.";
    expect(liveRegion(view.container)).toHaveTextContent(failed);
    const field = view.getByRole("textbox", { name: "Texto do resultado" });
    expect(field).toHaveAttribute("readonly");
    expect(field).toHaveValue(mapShareText(DATE, round, oneWrong, "pt-BR"));
    expect(field).toHaveAccessibleDescription(failed);
  });

  it("ignores the result buttons for 300 ms and a held Enter", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    playRound(view);
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: /^(Compartilhar|Copiar) resultado$/ }));
      fireEvent.click(view.getByRole("button", { name: "Ver fonte" }));
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(view.getByRole("button", { name: "Ver fonte" })).toHaveAttribute("aria-expanded", "false");
    advanceClock();
    pressEnter(view.getByRole("button", { name: "Ver fonte" }), true);
    expect(view.getByRole("button", { name: "Ver fonte" })).toHaveAttribute("aria-expanded", "false");
  });

  it("completes the round on give-up and reviews every correct country", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    fireEvent.click(view.getByRole("button", { name: "Desistir" }));
    fireEvent.click(view.getByRole("button", { name: "Sim, desistir" }));

    const title = view.getByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ });
    expect(title).toHaveAccessibleDescription("0 de 10 certas.");
    expect(view.queryByRole("button", { name: "Desistir" })).toBeNull();

    // The per-date answers stay behind "Ver fonte", as in the other games.
    expect(view.queryByText("Datas da rodada")).toBeNull();
    advanceClock();
    fireEvent.click(view.getByRole("button", { name: "Ver fonte" }));
    expect(view.getByText("Datas da rodada")).toBeInTheDocument();
    const toggle = view.getByRole("button", { name: "Ocultar fonte" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    const items = Array.from(panel.querySelectorAll<HTMLLIElement>("li.review-item"));
    expect(items).toHaveLength(round.length);
    for (const [index, event] of round.entries()) {
      expect(items[index]).toHaveTextContent(`País correto: ${label(event.country_iso_3166_1)}`);
      expect(items[index]).toHaveTextContent("Sua resposta: Sem resposta");
    }
  });

  it("asks for confirmation before giving up and keeps the round on cancel or Escape", () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    fireEvent.click(view.getByRole("button", { name: "Desistir" }));
    expect(view.getByRole("dialog", { name: "Desistir da partida?" })).toBeInTheDocument();
    expect(view.queryByRole("heading", { name: /^(Acertou todos os países!|Você acertou parte da rota!|Rota difícil hoje|Confira a rota)$/ })).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "Cancelar" }));
    expect(view.queryByRole("dialog", { name: "Desistir da partida?" })).toBeNull();
    expect(view.getByRole("button", { name: "Desistir" })).toBeInTheDocument();

    fireEvent.click(view.getByRole("button", { name: "Desistir" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(view.queryByRole("dialog", { name: "Desistir da partida?" })).toBeNull();
    expect(view.getByRole("button", { name: "Desistir" })).toBeInTheDocument();
  });

  it("shows English give-up confirmation copy on map pilot", () => {
    const view = render(<MapPilotGame locale="en" seedDate={DATE} />);
    fireEvent.click(view.getByRole("button", { name: "Give up" }));
    expect(view.getByRole("dialog", { name: "Give up this game?" })).toBeInTheDocument();
    expect(view.getByText("You will lose your progress in this game.")).toBeInTheDocument();
    fireEvent.click(view.getByRole("button", { name: "Cancel" }));
    expect(view.queryByRole("dialog")).toBeNull();
    expect(view.getByRole("button", { name: "Give up" })).toBeInTheDocument();
  });

  it("lists every date with both answers and its sources behind Ver fonte", () => {
    const view = finished();
    advanceClock();
    const toggle = view.getByRole("button", { name: "Ver fonte" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName("Ocultar fonte");
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel).not.toHaveAttribute("hidden");
    const items = Array.from(panel.querySelectorAll<HTMLLIElement>("li.review-item"));
    expect(items).toHaveLength(10);

    const wrongEvent = round[1]!;
    const second = items[1]!;
    expect(second).toHaveClass("is-wrong");
    expect(second).toHaveTextContent("Errada");
    expect(second).toHaveTextContent(`País correto: ${label(wrongEvent.country_iso_3166_1)}`);
    expect(second).toHaveTextContent(`Sua resposta: ${label(wrongFor(wrongEvent).country_iso_3166_1)}`);
    const hrefs = within(second).getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual([
      wrongEvent.source_url,
      wrongEvent.musicbrainz_event_url,
      `https://www.wikidata.org/w/index.php?title=${wrongEvent.country_check_wikidata_id}&oldid=${wrongEvent.country_check_wikidata_revid}`,
    ]);
    expect(second).toHaveTextContent(
      `País do local do show no Wikidata (${wrongEvent.country_check_wikidata_id}).`,
    );
    expect(second).toHaveTextContent(`revisão ${wrongEvent.country_check_wikidata_revid} · CC0`);
    expect(second).toHaveTextContent(`Local na fonte: ${readableScheduleLocator(wrongEvent.source_locator, wrongEvent.event_date)}`);
    expect(second).toHaveTextContent("Agenda conferida em");
    expect(items[0]).toHaveClass("is-correct");
    expect(items[0]).toHaveTextContent("Certa");

    fireEvent.click(toggle);
    expect(panel).toHaveAttribute("hidden");
    expect(toggle).toHaveAccessibleName("Ver fonte");
  });

  it("reads the schedule locator without the repeated date", () => {
    expect(readableScheduleLocator("GOYANG > GOYANG STADIUM > 2025-07-05", "2025-07-05")).toBe("GOYANG, GOYANG STADIUM");
    expect(readableScheduleLocator("GOYANG > GOYANG STADIUM", "2025-07-05")).toBe("GOYANG, GOYANG STADIUM");
    expect(readableScheduleLocator("", "2025-07-05")).toBe("");
  });

  it("has no axe violations while playing, answered and at the end", async () => {
    const view = render(<MapPilotGame locale="pt-BR" seedDate={DATE} />);
    expect((await axe.run(view.container)).violations).toEqual([]);
    answer(view, wrongFor(round[0]!).country_iso_3166_1);
    expect((await axe.run(view.container)).violations).toEqual([]);
    next(view);
    for (const [index, event] of round.slice(1).entries()) {
      answer(view, event.country_iso_3166_1);
      next(view, index === round.length - 2 ? "Ver resultado" : "Próxima data");
    }
    advanceClock();
    fireEvent.click(view.getByRole("button", { name: "Ver fonte" }));
    expect((await axe.run(view.container)).violations).toEqual([]);
  }, 15000);
});
