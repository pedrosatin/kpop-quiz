import { requireDefined } from "../../lib/guards";
import {
  mapPilotCountryLabel,
  mapPilotFeatures,
  mapPilotMetadata,
  type MapPilotCountry,
} from "../../data/map-pilot";
import type { Locale } from "../../lib/quiz-types";
import type { MapPilotCopy } from "./map-pilot-copy";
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

export type MapFeature = (typeof mapPilotFeatures)[number];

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

export function MapTarget({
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

export function MapOverlay({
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

export function PlayPaths({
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
            label={playable ? mapPilotCountryLabel(requireDefined(countryByFeature.get(feature.id), "Missing playable country"), locale) : undefined}
            onClick={onClick}
            onPick={onPick}
            onFocus={onFocus}
          />
        );
      })}
    </>
  );
}

export function FinishedPaths({ roundFeatures }: { roundFeatures: Set<string> }) {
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
