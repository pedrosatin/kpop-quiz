import type { RefObject } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { mapPilotFeatures, type MapPilotEvent } from "../../data/map-pilot";
import {
  clientToMap,
  fitScale,
  viewContains,
  WORLD_VIEW,
  zoomedView,
  type MapPoint,
  type MapRect,
} from "./map-pilot-geometry";
import { shapeOf } from "./map-pilot-targets";
import { useMapBox } from "./useMapBox";
import {
  isMapZoomable,
  isZoomSettled,
  revealsFocusedCountry,
  shownAnswer,
  zoomsOnClick,
  type ShownAnswer,
} from "./map-pilot-zoom";

export interface MapZoomTurn {
  /** The date on screen; undefined once the round is over. */
  current: MapPilotEvent | undefined;
  questionIndex: number;
  /** The committed answer for the date on screen. */
  selectedFeature: string | null;
}

export interface MapZoom {
  view: MapRect;
  /** Screen pixels per map unit; 0 until the map is measured. */
  scale: number;
  zoomed: boolean;
  /** The next pointer tap on the map zooms instead of selecting. */
  zoomFirst: boolean;
  /** The SVG's click: zooms where a pointer tapped the whole map. */
  zoomAt: (event: MouseEvent) => void;
  /** Player "Mapa inteiro": marks the view change for the FLIP zoom. */
  zoomOut: () => void;
  /**
   * True once for a player zoom (map tap or "Mapa inteiro"). Question change,
   * answer reveal and keyboard focus clear the zoom without marking.
   */
  takePlayerZoom: () => boolean;
  /** The click comes from a finger, a pen or a mouse, not from assistive technology. */
  isPointerClick: (event: MouseEvent) => boolean;
  /** No zoom, or one old enough for a tap to pick. */
  settled: () => boolean;
  /** Keyboard focus on a country out of the zoomed view shows the whole map. */
  revealFocused: (feature: { id: string; path: string }) => void;
  pointerHandlers: {
    onPointerDown: (event: PointerEvent) => void;
    onPointerCancel: () => void;
    onKeyDown: () => void;
  };
}

function clientRect(element: SVGSVGElement): MapRect {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

function anchorOf(featureId: string): MapPoint | undefined {
  const feature = mapPilotFeatures.find((candidate) => candidate.id === featureId);
  return feature && shapeOf(feature).anchor;
}

function useRevealAnswer({ key: answerKey, feature: answerFeature }: ShownAnswer, view: MapRect | null, zoomOut: () => void) {
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (answerKey === shown.current) return;
    shown.current = answerKey;
    const anchor = answerFeature === null ? undefined : anchorOf(answerFeature);
    if (view && anchor && !viewContains(view, anchor)) zoomOut();
  }, [answerKey, answerFeature, view, zoomOut]);
}

/**
 * Below 60rem the first tap on the whole map zooms into the tapped region.
 * Only a pointer zooms: a click from a screen reader, Voice Control or a
 * switch carries no pointerdown (or a detail of 0) and selects the country.
 */
export function useMapZoom(
  svg: RefObject<SVGSVGElement>,
  { current, questionIndex, selectedFeature }: MapZoomTurn,
  /** Finish a running FLIP before mapping a new tap (transform would skew clientToMap). */
  beforePlayerZoom?: () => void,
): MapZoom {
  const { box, narrow } = useMapBox(svg);
  const [center, setCenter] = useState<MapPoint | null>(null);
  const zoomedAt = useRef(-Infinity);
  const pointerDown = useRef<MapPoint | null>(null);
  const pointerRect = useRef<MapRect | null>(null);
  const playerZoom = useRef(false);
  const zoomable = isMapZoomable(narrow, box, current);
  const zoomCenter = zoomable ? center : null;
  const zoomedRect = useMemo(() => (zoomCenter ? zoomedView(zoomCenter, box) : null), [zoomCenter, box]);
  const view = zoomedRect ?? WORLD_VIEW;
  const zoomed = zoomedRect !== null;
  const clearZoom = useCallback(() => setCenter(null), []);
  const zoomOut = useCallback(() => {
    beforePlayerZoom?.();
    playerZoom.current = true;
    setCenter(null);
  }, [beforePlayerZoom]);
  const takePlayerZoom = useCallback(() => {
    const pending = playerZoom.current;
    playerZoom.current = false;
    return pending;
  }, []);

  useEffect(clearZoom, [questionIndex, clearZoom]);
  useEffect(() => {
    if (!zoomable) clearZoom();
  }, [zoomable, clearZoom]);

  useRevealAnswer(shownAnswer(current, questionIndex, selectedFeature), zoomedRect, clearZoom);

  const isPointerClick = (event: MouseEvent) => pointerDown.current !== null && event.detail > 0;

  function zoomAt(event: MouseEvent) {
    const down = pointerDown.current;
    pointerDown.current = null;
    if (!down || !zoomsOnClick(event.detail, zoomable, zoomed) || !svg.current) return;
    // The finger touched the frame the player saw, FLIP transform included: finishing the FLIP first would map it onto the final layout.
    const touched = pointerRect.current ?? clientRect(svg.current);
    beforePlayerZoom?.();
    zoomedAt.current = performance.now();
    playerZoom.current = true;
    setCenter(clientToMap(down, touched, WORLD_VIEW));
  }

  function revealFocused(feature: { id: string; path: string }) {
    if (revealsFocusedCountry(zoomed, pointerDown.current, view, feature)) clearZoom();
  }

  const clearPointer = () => { pointerDown.current = null; };

  return {
    view,
    scale: fitScale(box, view),
    zoomed,
    zoomFirst: zoomable && !zoomed,
    zoomAt,
    zoomOut,
    takePlayerZoom,
    isPointerClick,
    settled: () => isZoomSettled(zoomed, performance.now() - zoomedAt.current),
    revealFocused,
    pointerHandlers: {
      onPointerDown: (event: PointerEvent) => {
        pointerDown.current = { x: event.clientX, y: event.clientY };
        pointerRect.current = svg.current ? clientRect(svg.current) : null;
      },
      onPointerCancel: clearPointer,
      onKeyDown: clearPointer,
    },
  };
}
