import { useCallback, useLayoutEffect, useRef } from "preact/hooks";
import {
  mapPilotCountryLabel,
  mapPilotFeatures,
  mapPilotMetadata,
  type MapPilotCountry,
  type MapPilotEvent,
} from "../../data/map-pilot";
import { prefersReducedMotion } from "../../lib/motion";
import type { Locale } from "../../lib/quiz-types";
import type { MapPilotCopy } from "./map-pilot-copy";
import { viewBoxValue, type MapRect } from "./map-pilot-geometry";
import {
  copyScreenRect,
  flipTransform,
  sameMapRect,
  zoomMotionTiming,
  type ScreenRect,
} from "./map-zoom-flip";
import {
  classes,
  pathClass,
  pathState,
  shapeOf,
  targetClass,
  targetState,
  type MapPickContext,
  type PathState,
  type TargetContext,
} from "./map-pilot-targets";
import { useMapZoom } from "./useMapZoom";

export interface MapPilotMapProps {
  locale: Locale;
  copy: MapPilotCopy;
  /** The date on screen; undefined once the round is over. */
  current: MapPilotEvent | undefined;
  questionIndex: number;
  playableFeatures: Set<string>;
  roundFeatures: Set<string>;
  countryByFeature: Map<string, MapPilotCountry>;
  /** The committed answer for the date on screen. */
  selectedFeature: string | null;
  /** The committed answer, else the pending pick. */
  highlightFeature: string | null;
  onSelect: (featureId: string) => void;
}

type MapFeature = (typeof mapPilotFeatures)[number];

function MapFeaturePath({
  feature,
  state,
  label,
  onClick,
  onPick,
  onFocus,
}: {
  feature: MapFeature;
  state: PathState;
  label: string | undefined;
  onClick: (featureId: string, event: MouseEvent) => void;
  onPick: (featureId: string) => void;
  onFocus: (feature: MapFeature) => void;
}) {
  if (!state.playable) {
    return <path d={feature.path} class={pathClass(state)} fill-rule="evenodd" tabindex={-1} />;
  }
  return (
    <path
      d={feature.path}
      class={pathClass(state)}
      fill-rule="evenodd"
      role="button"
      tabindex={state.focusable ? 0 : -1}
      aria-label={label}
      aria-pressed={state.isSelected}
      onClick={(event) => onClick(feature.id, event)}
      onFocus={() => onFocus(feature)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onPick(feature.id);
        }
      }}
    />
  );
}

function MapTarget({
  feature,
  ctx,
  onPick,
}: {
  feature: MapFeature;
  ctx: TargetContext;
  onPick: (featureId: string) => void;
}) {
  const shape = shapeOf(feature);
  const state = targetState(shape, feature.id, ctx);
  return (
    <circle
      class={targetClass(state)}
      cx={shape.anchor.x}
      cy={shape.anchor.y}
      r={state.radius}
      aria-hidden="true"
      data-feature={feature.id}
      onClick={state.selects ? () => onPick(feature.id) : undefined}
    />
  );
}

function MapOverlay({
  copy,
  hint,
  zoomed,
  onZoomOut,
}: {
  copy: MapPilotCopy;
  hint: boolean;
  zoomed: boolean;
  onZoomOut: () => void;
}) {
  return (
    <>
      {hint && <p class="map-pilot-zoom-hint" aria-hidden="true">{copy.zoomHint}</p>}
      {zoomed && (
        <div class="map-pilot-zoom-bar">
          <button type="button" class="btn btn-secondary map-pilot-zoom-out" onClick={onZoomOut}>
            {copy.zoomOut}
          </button>
        </div>
      )}
      <p class="map-pilot-attribution">{copy.mapCredit} {mapPilotMetadata.mapVersion} · {mapPilotMetadata.mapScale}</p>
    </>
  );
}

function PlayPaths({
  locale,
  playableFeatures,
  countryByFeature,
  ctx,
  onClick,
  onPick,
  onFocus,
}: {
  locale: Locale;
  playableFeatures: Set<string>;
  countryByFeature: Map<string, MapPilotCountry>;
  ctx: MapPickContext;
  onClick: (featureId: string, event: MouseEvent) => void;
  onPick: (featureId: string) => void;
  onFocus: (feature: MapFeature) => void;
}) {
  return (
    <>
      {mapPilotFeatures.map((feature) => {
        const playable = playableFeatures.has(feature.id);
        return (
          <MapFeaturePath
            key={feature.id}
            feature={feature}
            state={pathState(feature.id, playable, ctx)}
            label={playable ? mapPilotCountryLabel(countryByFeature.get(feature.id)!, locale) : undefined}
            onClick={onClick}
            onPick={onPick}
            onFocus={onFocus}
          />
        );
      })}
    </>
  );
}

function FinishedPaths({ roundFeatures }: { roundFeatures: Set<string> }) {
  return (
    <>
      {mapPilotFeatures.map((feature) => (
        <path
          key={feature.id}
          d={feature.path}
          class={classes("map-pilot-feature", roundFeatures.has(feature.id) && "is-answer")}
          fill-rule="evenodd"
        />
      ))}
    </>
  );
}

export function MapPilotMap({
  locale,
  copy,
  current,
  questionIndex,
  playableFeatures,
  roundFeatures,
  countryByFeature,
  selectedFeature,
  highlightFeature,
  onSelect,
}: MapPilotMapProps) {
  const svg = useRef<SVGSVGElement>(null);
  const snapshot = useRef<{ view: MapRect; rect: ScreenRect } | null>(null);
  const flipOrigin = useRef<{ view: MapRect; rect: ScreenRect } | null>(null);
  const flipAnim = useRef<Animation | null>(null);
  const flipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearFlipTimer = useCallback(() => {
    if (flipTimer.current !== null) {
      clearTimeout(flipTimer.current);
      flipTimer.current = null;
    }
  }, []);

  const finishFlip = useCallback(() => {
    clearFlipTimer();
    const anim = flipAnim.current;
    if (anim) {
      try {
        anim.finish();
      } catch {
        anim.cancel();
      }
    }
    // The snapshot rect is viewport-relative and goes stale after scrolling;
    // a player gesture refreshes it before starting the next FLIP.
    if (snapshot.current && svg.current) {
      snapshot.current = { view: snapshot.current.view, rect: copyScreenRect(svg.current.getBoundingClientRect()) };
    }
  }, [clearFlipTimer]);

  const zoom = useMapZoom(svg, { current, questionIndex, selectedFeature }, finishFlip);
  const ctx: MapPickContext = {
    selectedFeature,
    highlightFeature,
    answerFeature: current ? current.map_feature_id : null,
    pickable: current !== undefined && selectedFeature === null,
    pointerSelects: !zoom.zoomFirst,
  };
  const targetCtx: TargetContext = { ...ctx, finished: !current, zoomed: zoom.zoomed, scale: zoom.scale };
  const targetSet = current ? playableFeatures : roundFeatures;
  const targetFeatures = zoom.scale > 0 ? mapPilotFeatures.filter((feature) => targetSet.has(feature.id)) : [];

  function pickByPointer(featureId: string) {
    if (zoom.settled()) onSelect(featureId);
  }

  function pathClick(featureId: string, event: MouseEvent) {
    if (!(zoom.zoomFirst && zoom.isPointerClick(event))) pickByPointer(featureId);
  }

  function zoomOutToMap() {
    zoom.zoomOut();
    svg.current?.focus({ preventScroll: true });
  }

  const { view: nextView, zoomed, takePlayerZoom } = zoom;
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    // Narrowed copy: nested function declarations lose the `el` narrowing.
    const svgEl: SVGSVGElement = el;

    const previous = snapshot.current;
    const viewChanged = !previous || !sameMapRect(previous.view, nextView);
    // Consume the flag even when the view did not change, so a marked gesture
    // cannot leak into a later non-player change (reveal, keyboard focus).
    const player = takePlayerZoom();

    function clearFlip() {
      clearFlipTimer();
      flipAnim.current?.cancel();
      flipAnim.current = null;
      flipOrigin.current = null;
      svgEl.style.overflow = "";
      svgEl.style.transformOrigin = "";
    }

    function layoutRect(): ScreenRect {
      return copyScreenRect(svgEl.getBoundingClientRect());
    }

    function runFlip(origin: { view: MapRect; rect: ScreenRect }, elapsed: number, nextRect: ScreenRect) {
      const timing = zoomMotionTiming();
      if (!timing || typeof svgEl.animate !== "function") return;
      const { tx, ty, s } = flipTransform(origin.view, origin.rect, nextView, nextRect);
      // A zero-size rect (display:none) yields k = 0 and NaN transforms.
      if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(tx) || !Number.isFinite(ty)) return;
      svgEl.style.overflow = "visible";
      svgEl.style.transformOrigin = "0 0";
      const anim = svgEl.animate(
        [{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }, { transform: "none" }],
        timing,
      );
      anim.currentTime = elapsed;
      flipAnim.current = anim;
      // WAAPI ignores Playwright's installed clock; a timeout does not, so the
      // zoom-guard fastForward in e2e finishes the FLIP before targets are measured.
      clearFlipTimer();
      const duration = typeof timing.duration === "number" ? timing.duration : 200;
      const remaining = Math.max(0, duration - (typeof elapsed === "number" ? elapsed : 0));
      flipTimer.current = setTimeout(() => {
        flipTimer.current = null;
        if (flipAnim.current !== anim) return;
        try {
          anim.finish();
        } catch {
          anim.cancel();
        }
      }, remaining);
      anim.finished.then(
        () => {
          if (flipAnim.current === anim) {
            clearFlipTimer();
            flipAnim.current = null;
            flipOrigin.current = null;
            svgEl.style.overflow = "";
            svgEl.style.transformOrigin = "";
          }
        },
        () => {},
      );
    }

    const continueFlip = viewChanged && flipOrigin.current && flipAnim.current && !prefersReducedMotion();
    const startFlip = viewChanged && player && previous && !prefersReducedMotion();

    if (startFlip || continueFlip) {
      if (startFlip && previous) {
        flipOrigin.current = { view: previous.view, rect: previous.rect };
      }
      const origin = flipOrigin.current!;
      // A fresh player gesture starts the FLIP at 0: the previous animation was
      // just finished/cancelled, and its currentTime (already at the duration)
      // would make the new FLIP end instantly.
      const elapsed = startFlip ? 0 : typeof flipAnim.current?.currentTime === "number" ? flipAnim.current.currentTime : 0;
      // Cancel before measuring: getBoundingClientRect follows the FLIP transform.
      flipAnim.current?.cancel();
      flipAnim.current = null;
      const nextRect = layoutRect();
      runFlip(origin, elapsed, nextRect);
      snapshot.current = { view: nextView, rect: nextRect };
      return;
    }

    if (viewChanged) clearFlip();
    if (!flipAnim.current) {
      snapshot.current = { view: nextView, rect: layoutRect() };
    }

    return () => {
      clearFlipTimer();
    };
  }, [nextView, zoomed, takePlayerZoom, clearFlipTimer]);

  return (
    <div class={classes("map-pilot-map-wrap", zoom.zoomed && "is-zoomed")}>
      <svg /* oxlint-disable-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- o zoom por clique é complementar; países, zoom e ajustes têm controles de teclado próprios */
        ref={svg}
        class={classes("map-pilot-world-map", zoom.zoomFirst && "is-zoomable")}
        viewBox={viewBoxValue(zoom.view)}
        role={current ? "group" : "img"}
        aria-label={current ? copy.mapLabel : copy.resultMapLabel}
        tabindex={current ? -1 : undefined}
        onClick={zoom.zoomAt}
        {...zoom.pointerHandlers}
      >
        {current
          ? (
            <PlayPaths
              locale={locale}
              playableFeatures={playableFeatures}
              countryByFeature={countryByFeature}
              ctx={ctx}
              onClick={pathClick}
              onPick={onSelect}
              onFocus={zoom.revealFocused}
            />
          )
          : <FinishedPaths roundFeatures={roundFeatures} />}
        {targetFeatures.map((feature) => (
          <MapTarget key={`target-${feature.id}`} feature={feature} ctx={targetCtx} onPick={pickByPointer} />
        ))}
      </svg>
      <MapOverlay copy={copy} hint={zoom.zoomFirst && ctx.pickable} zoomed={zoom.zoomed} onZoomOut={zoomOutToMap} />
    </div>
  );
}
