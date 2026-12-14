import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mapPilotCountries,
  mapPilotCountryLabel,
  mapPilotEvents,
  mapPilotFeatures,
  selectMapPilotRound,
} from "../../data/map-pilot";
import { MAP_PILOT_COPY } from "./map-pilot-copy";
import { featureShape } from "./map-pilot-geometry";
import { MapPilotMap } from "./MapPilotMap";
import { MAP_ZOOM_QUERY } from "./useMapBox";

vi.mock("../../../../data/map-pilot/deadline-events.json", async () => ({
  default: (await import("../../tests/fixtures/map-pilot-deadline-events.json")).default,
}));

const DATE = "2026-09-24";
const round = selectMapPilotRound(mapPilotEvents, DATE);
const playableFeatures = new Set(mapPilotCountries.map((c) => c.map_feature_id));
const roundFeatures = new Set(round.map((e) => e.map_feature_id));
const countryByFeature = new Map(mapPilotCountries.map((c) => [c.map_feature_id, c]));
const PHONE_MAP = { left: 20, top: 400, width: 300, height: 180 };

function createAnimationMock() {
  let resolveFinished!: () => void;
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  const anim = {
    currentTime: 0,
    finished,
    finish: vi.fn<() => void>(() => resolveFinished()),
    cancel: vi.fn<() => void>(),
  };
  return { anim, resolveFinished };
}

function setupEnvironment({ narrow = true, reducedMotion = false } = {}) {
  document.documentElement.style.setProperty("--duration-ui", "200ms");
  document.documentElement.style.setProperty("--ease-out", "cubic-bezier(0.23, 1, 0.32, 1)");

  vi.stubGlobal("matchMedia", (query: string) => ({
    matches:
      (query === MAP_ZOOM_QUERY && narrow) ||
      (query === "(prefers-reduced-motion: reduce)" && reducedMotion),
    media: query,
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const rect = this.classList.contains("map-pilot-world-map")
      ? PHONE_MAP
      : { left: 0, top: 0, width: 0, height: 0 };
    const { left, top, width, height } = rect;
    return {
      left,
      top,
      width,
      height,
      x: left,
      y: top,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    };
  });
}

function rectOf(rect: typeof PHONE_MAP) {
  return {
    ...rect,
    x: rect.left,
    y: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => ({}),
  };
}

function stubAnimate(impl: () => unknown) {
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value: impl,
  });
}

function anchorOf(featureId: string) {
  return featureShape(mapPilotFeatures.find((candidate) => candidate.id === featureId)!.path).anchor;
}

function tapWorld(svg: SVGSVGElement, x: number, y: number) {
  const init = {
    clientX: PHONE_MAP.left + x * 0.25,
    clientY: PHONE_MAP.top + 30 + (y - 20) * 0.25,
  };
  fireEvent.pointerDown(svg, init);
  fireEvent.click(svg, { detail: 1, ...init });
}

const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");

describe("MapPilotMap", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty("--duration-ui");
    document.documentElement.style.removeProperty("--ease-out");
    if (originalAnimate) Object.defineProperty(Element.prototype, "animate", originalAnimate);
    else Reflect.deleteProperty(Element.prototype, "animate");
  });

  it("renders playable countries as buttons and non-playable paths as non-interactive", () => {
    setupEnvironment({ narrow: false });
    const onSelect = vi.fn<(featureId: string) => void>();
    const { container } = render(
      <MapPilotMap
        locale="pt-BR"
        copy={MAP_PILOT_COPY["pt-BR"]}
        current={round[0]}
        questionIndex={0}
        playableFeatures={playableFeatures}
        roundFeatures={roundFeatures}
        countryByFeature={countryByFeature}
        selectedFeature={null}
        highlightFeature="FRA"
        onSelect={onSelect}
      />,
    );

    const svg = container.querySelector<SVGSVGElement>(".map-pilot-world-map")!;
    expect(svg.getAttribute("role")).toBe("group");
    expect(svg.getAttribute("aria-label")).toBe(MAP_PILOT_COPY["pt-BR"].mapLabel);
    expect(svg.getAttribute("tabindex")).toBe("-1");

    const franceLabel = mapPilotCountryLabel(countryByFeature.get("FRA")!, "pt-BR");
    const france = container.querySelector<SVGPathElement>(`path[aria-label="${franceLabel}"]`)!;
    expect(france.getAttribute("role")).toBe("button");
    expect(france.getAttribute("tabindex")).toBe("0");
    expect(france).toHaveClass("is-focusable", "is-pickable", "is-selected");

    const buttons = container.querySelectorAll('path[role="button"]');
    expect(buttons.length).toBe(playableFeatures.size);

    const nonPlayable = container.querySelectorAll('path:not([role="button"])');
    expect(nonPlayable.length).toBe(mapPilotFeatures.length - playableFeatures.size);
    expect(nonPlayable[0]?.getAttribute("tabindex")).toBe("-1");
  });

  it("renders finished round as an img with answer highlights and no interactive buttons", () => {
    setupEnvironment({ narrow: false });
    const { container } = render(
      <MapPilotMap
        locale="en"
        copy={MAP_PILOT_COPY.en}
        current={undefined}
        questionIndex={round.length}
        playableFeatures={playableFeatures}
        roundFeatures={roundFeatures}
        countryByFeature={countryByFeature}
        selectedFeature={null}
        highlightFeature={null}
        onSelect={vi.fn<(featureId: string) => void>()}
      />,
    );

    const svg = container.querySelector<SVGSVGElement>(".map-pilot-world-map")!;
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe(MAP_PILOT_COPY.en.resultMapLabel);
    expect(svg.getAttribute("tabindex")).toBeNull();
    expect(container.querySelectorAll('path[role="button"]').length).toBe(0);
    expect(container.querySelectorAll("path.is-answer").length).toBe(roundFeatures.size);
  });

  it("runs FLIP animation on player zoom in and zoom out, and focuses SVG on zoom out", async () => {
    setupEnvironment({ narrow: true, reducedMotion: false });
    const mocks: ReturnType<typeof createAnimationMock>[] = [];
    const animateSpy = vi.fn<() => ReturnType<typeof createAnimationMock>["anim"]>(() => {
      const m = createAnimationMock();
      mocks.push(m);
      return m.anim;
    });
    stubAnimate(animateSpy);

    const { container } = render(
      <MapPilotMap
        locale="pt-BR"
        copy={MAP_PILOT_COPY["pt-BR"]}
        current={round[0]}
        questionIndex={0}
        playableFeatures={playableFeatures}
        roundFeatures={roundFeatures}
        countryByFeature={countryByFeature}
        selectedFeature={null}
        highlightFeature={null}
        onSelect={vi.fn<(featureId: string) => void>()}
      />,
    );

    const svg = container.querySelector<SVGSVGElement>(".map-pilot-world-map")!;
    expect(animateSpy).not.toHaveBeenCalled();

    const france = anchorOf("FRA");
    tapWorld(svg, france.x, france.y);

    expect(animateSpy).toHaveBeenCalledTimes(1);
    expect(svg.style.overflow).toBe("visible");
    expect(svg.style.transformOrigin).toBe("0px 0px");
    expect(mocks[0]!.anim.finish).not.toHaveBeenCalled();

    mocks[0]!.resolveFinished();
    await mocks[0]!.anim.finished;
    expect(svg.style.overflow).toBe("");
    expect(svg.style.transformOrigin).toBe("");

    const zoomOutBtn = screen.getByRole("button", { name: MAP_PILOT_COPY["pt-BR"].zoomOut });
    zoomOutBtn.focus();
    fireEvent.click(zoomOutBtn);

    expect(animateSpy).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(svg);
  });

  it("zooms where the finger touched a map still moving in the zoom out FLIP", () => {
    setupEnvironment({ narrow: true, reducedMotion: false });
    const mocks: ReturnType<typeof createAnimationMock>[] = [];
    stubAnimate(() => {
      const m = createAnimationMock();
      mocks.push(m);
      return m.anim;
    });

    const { container } = render(
      <MapPilotMap
        locale="pt-BR"
        copy={MAP_PILOT_COPY["pt-BR"]}
        current={round[0]}
        questionIndex={0}
        playableFeatures={playableFeatures}
        roundFeatures={roundFeatures}
        countryByFeature={countryByFeature}
        selectedFeature={null}
        highlightFeature={null}
        onSelect={vi.fn<(featureId: string) => void>()}
      />,
    );
    const svg = container.querySelector<SVGSVGElement>(".map-pilot-world-map")!;
    const france = anchorOf("FRA");
    tapWorld(svg, france.x, france.y);
    fireEvent.click(screen.getByRole("button", { name: MAP_PILOT_COPY["pt-BR"].zoomOut }));
    expect(mocks).toHaveLength(2);

    // Half way through the zoom out the SVG is scaled and moved by the FLIP transform.
    const inFlight = { left: 100, top: 420, width: 150, height: 90 };
    let svgRect = inFlight;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return rectOf(this.classList.contains("map-pilot-world-map") ? svgRect : { left: 0, top: 0, width: 0, height: 0 });
    });
    mocks[1]!.anim.finish.mockImplementation(() => { svgRect = PHONE_MAP; });

    // The player sees world point (600, 260) at this frame: 0.125 px per unit, 15px of letterbox above.
    const init = { clientX: inFlight.left + 600 * 0.125, clientY: inFlight.top + 15 + (260 - 20) * 0.125 };
    fireEvent.pointerDown(svg, init);
    fireEvent.click(svg, { detail: 1, ...init });

    const [x, y, width, height] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(x! + width! / 2).toBeCloseTo(600, 0);
    expect(y! + height! / 2).toBeCloseTo(260, 0);
  });

  it("skips FLIP animation when prefers-reduced-motion is active", () => {
    setupEnvironment({ narrow: true, reducedMotion: true });
    const animateSpy = vi.fn<() => void>();
    stubAnimate(animateSpy);

    const { container } = render(
      <MapPilotMap
        locale="pt-BR"
        copy={MAP_PILOT_COPY["pt-BR"]}
        current={round[0]}
        questionIndex={0}
        playableFeatures={playableFeatures}
        roundFeatures={roundFeatures}
        countryByFeature={countryByFeature}
        selectedFeature={null}
        highlightFeature={null}
        onSelect={vi.fn<(featureId: string) => void>()}
      />,
    );

    const svg = container.querySelector<SVGSVGElement>(".map-pilot-world-map")!;
    const france = anchorOf("FRA");
    tapWorld(svg, france.x, france.y);

    expect(animateSpy).not.toHaveBeenCalled();
    expect(svg.getAttribute("viewBox")).not.toBe("0 20 1200 480");

    const zoomOutBtn = screen.getByRole("button", { name: MAP_PILOT_COPY["pt-BR"].zoomOut });
    fireEvent.click(zoomOutBtn);
    expect(animateSpy).not.toHaveBeenCalled();
    expect(svg.getAttribute("viewBox")).toBe("0 20 1200 480");
  });

  it("zooms out without FLIP when keyboard focus moves to an out-of-view country", async () => {
    setupEnvironment({ narrow: true, reducedMotion: false });
    const mocks: ReturnType<typeof createAnimationMock>[] = [];
    const animateSpy = vi.fn<() => ReturnType<typeof createAnimationMock>["anim"]>(() => {
      const m = createAnimationMock();
      mocks.push(m);
      return m.anim;
    });
    stubAnimate(animateSpy);

    const { container } = render(
      <MapPilotMap
        locale="pt-BR"
        copy={MAP_PILOT_COPY["pt-BR"]}
        current={round[0]}
        questionIndex={0}
        playableFeatures={playableFeatures}
        roundFeatures={roundFeatures}
        countryByFeature={countryByFeature}
        selectedFeature={null}
        highlightFeature={null}
        onSelect={vi.fn<(featureId: string) => void>()}
      />,
    );

    const svg = container.querySelector<SVGSVGElement>(".map-pilot-world-map")!;
    const france = anchorOf("FRA");
    tapWorld(svg, france.x, france.y);
    expect(animateSpy).toHaveBeenCalledTimes(1);

    mocks[0]!.resolveFinished();
    await mocks[0]!.anim.finished;

    const japanLabel = mapPilotCountryLabel(countryByFeature.get("JPN")!, "pt-BR");
    const japan = container.querySelector<SVGPathElement>(`path[aria-label="${japanLabel}"]`)!;
    fireEvent.keyDown(svg);
    fireEvent.focus(japan);

    expect(svg.getAttribute("viewBox")).toBe("0 20 1200 480");
    expect(animateSpy).toHaveBeenCalledTimes(1);
  });
});
