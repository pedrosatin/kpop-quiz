import type { CategoryBannerProps } from "./types";

export function CategoryBanner({
  category,
  allItems,
  items,
  locale,
  messages,
  displayNames,
  enter,
  enterStep = 0,
}: CategoryBannerProps) {
  const itemsList = allItems ?? items ?? [];
  const itemNames = category.item_ids
    .map((id) => {
      const item = itemsList.find((i) => i.id === id);
      return displayNames?.get(id) || item?.labels[locale] || item?.canonical_name || id;
    })
    .join(", ");

  const categoryLabel = category.label[locale] || category.label["pt-BR"];

  const ariaDescription = messages.connectionsCategorySolvedAria
    ? messages.connectionsCategorySolvedAria(category.difficulty_level, categoryLabel, itemNames)
    : `${categoryLabel}: ${itemNames}`;

  return (
    <div
      class={`connections-banner connections-banner-level-${category.difficulty_level}`}
      role="region"
      aria-label={ariaDescription}
      data-enter={enter}
      data-enter-step={enter ? enterStep : undefined}
      data-reduced-motion={enter ? "fade" : undefined}
    >
      <div class="connections-banner-content">
        <h3 class="connections-banner-title">
          <span class="visually-hidden connections-banner-level">{messages.connectionsLevelAria} {category.difficulty_level}: </span>
          {categoryLabel}
        </h3>
        <p class="connections-banner-items">{itemNames}</p>
      </div>
    </div>
  );
}
