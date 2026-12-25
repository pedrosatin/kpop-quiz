import { render, screen } from "@testing-library/preact";
import { expect, it } from "vitest";
import { getMessages } from "../../i18n/catalog";
import { WikidataLink } from "./WikidataLink";

it.each(["pt-BR", "en"] as const)("%s: the accessible name starts with the visible text", (locale) => {
  const messages = getMessages(locale);
  render(<WikidataLink id="Q1" name="TWICE" messages={messages} />);
  const link = screen.getByRole("link");
  expect(link).toHaveAttribute("href", "https://www.wikidata.org/wiki/Q1");
  expect(link).toHaveAccessibleName(`${link.textContent}, TWICE`);
});
