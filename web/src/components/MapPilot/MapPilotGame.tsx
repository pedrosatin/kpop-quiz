import { useSkipTarget } from "../../lib/use-skip-target";
import { useEffect, useMemo, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/games/map-pilot.css";
import {
  mapPilotCountries,
  mapPilotEvents,
  selectMapPilotRound,
} from "../../data/map-pilot";
import type { Locale } from "../../lib/quiz-types";
import { dailyReferenceDate } from "../../data/daily-artifact";
import { loadMapPilotSave, roundStateFromSave } from "./map-pilot-progress";
import { MAP_PILOT_COPY } from "./map-pilot-copy";
import { MapPilotGameContent, NEXT_GUARD_MS, type RoundState } from "./MapPilotGameContent";
import { SkeletonBar, SkeletonBars, SkeletonRegion } from "../Skeleton/Skeleton";

export { NEXT_GUARD_MS };

interface MapPilotGameProps {
  locale: Locale;
  seedDate?: string;
}

const playableFeatures = new Set(mapPilotCountries.map((country) => country.map_feature_id));
const countryByFeature = new Map(mapPilotCountries.map((country) => [country.map_feature_id, country]));

export function MapPilotGame({ locale, seedDate }: MapPilotGameProps) {
  useSkipTarget("map-game");
  const copy = MAP_PILOT_COPY[locale];
  const [game, setGame] = useState<RoundState | null>(null);
  useEffect(() => {
    if (game !== null) return;
    const date = seedDate ?? dailyReferenceDate();
    const saved = loadMapPilotSave(date, selectMapPilotRound(mapPilotEvents, date), playableFeatures);
    setGame(roundStateFromSave(date, saved));
  }, [game, seedDate]);
  const roundDate = game?.date ?? null;
  const round = useMemo(
    () => (roundDate === null ? [] : selectMapPilotRound(mapPilotEvents, roundDate)),
    [roundDate],
  );

  if (game === null) {
    return (
      <section class="map-pilot-state map-pilot-loading" aria-busy="true">
        <SkeletonRegion label={copy.loading}>
          <div class="map-pilot-skeleton">
            <SkeletonBar class="map-pilot-skeleton-map" />
            <div class="map-pilot-skeleton-list">
              <SkeletonBars count={4} class="map-pilot-skeleton-country" />
            </div>
          </div>
        </SkeletonRegion>
      </section>
    );
  }

  if (round.length === 0) {
    return <section class="map-pilot-state" role="status">{copy.empty}</section>;
  }

  return (
    <MapPilotGameContent
      locale={locale}
      copy={copy}
      game={game}
      setGame={setGame}
      round={round}
      playableFeatures={playableFeatures}
      countryByFeature={countryByFeature}
    />
  );
}
