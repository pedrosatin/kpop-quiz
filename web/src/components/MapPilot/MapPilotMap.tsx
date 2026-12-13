import { useCallback, useRef } from "preact/hooks";
import {
  mapPilotFeatures,
  type MapPilotCountry,
  type MapPilotEvent,
} from "../../data/map-pilot";
import type { Locale } from "../../lib/quiz-types";
import type { MapPilotCopy } from "./map-pilot-copy";
import { viewBoxValue } from "./map-pilot-geometry";
import {
  classes,
  type MapPickContext,
  type TargetContext,
} from "./map-pilot-targets";
import { FinishedPaths, MapOverlay, MapTarget, PlayPaths } from "./MapPilotLayers";
import { useMapZoom } from "./useMapZoom";
import { useMapZoomFlip } from "./useMapZoomFlip";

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
  const finishFlipRef = useRef<() => void>(() => {});
  const onBeforeZoom = useCallback(() => finishFlipRef.current(), []);
  const zoom = useMapZoom(svg, { current, questionIndex, selectedFeature }, onBeforeZoom);
  finishFlipRef.current = useMapZoomFlip(svg, zoom.view, zoom.takePlayerZoom);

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
