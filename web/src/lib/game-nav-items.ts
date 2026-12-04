import type { Messages, SeoRouteKey } from "../i18n/catalog-types";
import type { GameNavItem } from "../components/GameNav/GameNav";
import { DAILY_GAMES } from "./daily-progress";
import type { Locale } from "./quiz-types";
import { seoGameName, seoRoute } from "./seo-routes";

export function gameNavItems(
  locale: Locale,
  messages: Messages,
  base: string,
  active: SeoRouteKey | null,
): GameNavItem[] {
  return DAILY_GAMES.map((key) => ({
    key,
    label: seoGameName(key, messages),
    href: `${base}${seoRoute(key, locale).path}`,
    isActive: key === active,
  }));
}
