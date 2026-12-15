import type { ComponentType } from "preact";
import type { StatsModalProps } from "./StatsModal";

export type StatsModalComponent = ComponentType<StatsModalProps>;

let statsModalLoader: Promise<StatsModalComponent> | null = null;

export function loadStatsModal(): Promise<StatsModalComponent> {
  statsModalLoader ??= import("./StatsModal").then((mod) => mod.StatsModal);
  return statsModalLoader;
}
