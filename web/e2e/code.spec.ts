import { test, expect, type Page } from "@playwright/test";
import { fixedCodeGroups } from "./helpers/fixed-daily";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { reloadPersisted } from "./helpers/passive-effects";
import { chooseCode } from "./helpers/code-picks";
import { crossGuard } from "./helpers/guard-clock";
import { RESULT_GUARD_MS } from "../src/components/Results/use-result-action-guard";

// The pilot artifact stays committed as the fixed example; the specs serve it
// as the day's artifact through route interception, so the secret is known.
const artifact = fixedCodeGroups;
const secret = artifact.secret as [string, string, string, string];
const prefix = process.env.ASTRO_BASE?.replace(/\/$/, "") ?? "";
const route = "/pt-br/codigo/";

async function open(page: Page, baseURL: string | undefined, path = route) {
  // The daily pipeline may publish without the group code file, so the
  // browser suite always plays against the known artifact instead of the
  // committed (absent) daily file.
  await page.route("**/data/code-groups.daily.json", (request) => request.fulfill({ json: artifact }));
  await page.route("**/data/next/code-groups.daily.json", (request) => request.fulfill({ status: 404, body: "missing" }));
  await page.goto(joinBaseUrl(baseURL!, prefix + path));
  await expect(page.locator("#code-groups")).toBeVisible();
}
// The pilot is today's board only on its own date; on any later day the
// game would show it as an earlier day's board.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${artifact.reference_date}T15:00:00Z`));
});

async function choose(page: Page, guess: string[], keyboard = false) {
  await chooseCode(page, guess, keyboard);
}

test("rejects input errors, returns aggregate displacement, then wins", async ({ page, baseURL }) => {
  await open(page,baseURL);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(page.getByTestId("games-menu-button")).toBeVisible();
  const submit = page.getByRole("button",{name:"Enviar palpite"});
  await expect(submit).toBeDisabled();
  await expect(page.getByTestId("code-remaining")).toContainText("10");
  await choose(page,[secret[0],secret[1],secret[2]]);
  await page.locator(`.code-chip[data-qid="${secret[0]}"]`).click();
  await expect(page.locator(".code-slot.is-filled")).toHaveCount(2);
  await expect(submit).toBeDisabled();
  await expect(page.getByTestId("code-remaining")).toContainText("10");
  await choose(page,[secret[1],secret[2],secret[3],secret[0]]);
  await submit.click();
  await expect(page.locator(".code-history li")).toHaveCount(1);
  await expect(page.locator(".code-history li")).toContainText("0 exatos · 4 deslocados");
  await expect(page.getByTestId("code-remaining")).toContainText("9");
  const unused: string[] = artifact.symbols.filter((s: {qid:string}) => !secret.includes(s.qid)).map((s: {qid:string}) => s.qid);
  await choose(page,[unused[0]!,unused[1]!,secret[0],secret[1]]);
  await submit.click();
  await expect(page.locator(".code-history li").nth(1)).toContainText("0 exatos · 2 deslocados");
  await choose(page,secret);
  await submit.click();
  await expect(page.locator(".game-result")).toContainText("Você quebrou o código!");
  await expect(submit).toHaveCount(0);
  await expect(page.locator(".code-source")).toBeHidden();
  await crossGuard(page, RESULT_GUARD_MS + 50);
  await page.getByTestId("game-result").getByRole("button", { name: "Ver fonte" }).click();
  await expect(page.locator(".game-result li a")).toHaveCount(6);
  // The form closes on the win itself, the same way a reload shows it.
  await expectFinishedLayout(page);
  await reloadPersisted(page);
  await expect(page.locator(".game-result")).toContainText("Você quebrou o código!");
  await expectFinishedLayout(page);
});

/** Distinct orders of the secret that miss it, enough to run out of attempts. */
function wrongGuesses(count: number): string[][] {
  const orders = (ids: string[]): string[][] =>
    ids.length <= 1 ? [ids] : ids.flatMap((id, i) => orders(ids.filter((_, j) => j !== i)).map((rest) => [id, ...rest]));
  return orders(secret).filter((ids) => ids.join() !== secret.join()).slice(0, count);
}

/** The form and the history, then the result in the action bar; the counter is gone and every control is locked. */
async function expectFinishedLayout(page: Page) {
  await expect(page.getByTestId("code-remaining")).toHaveCount(0);
  const layout = await page.locator("#code-groups").evaluate((board) => {
    const top = (selector: string) => board.querySelector(selector)!.getBoundingClientRect().top;
    return {
      order: [top("form"), top(".code-history"), top(".game-result")],
      locked: [...board.querySelectorAll<HTMLButtonElement>("form button")]
        .map((control) => control.disabled),
    };
  });
  expect(layout.order).toEqual([...layout.order].toSorted((a, b) => a - b));
  expect(layout.locked).toEqual(Array(10).fill(true));
}

for (const [path, submitLabel, repeatedText] of [
  ["/pt-br/codigo/", "Enviar palpite", "Você já tentou esse palpite. Nenhuma tentativa usada."],
  ["/en/code/", "Submit guess", "You already tried that guess. No attempt used."],
] as const) {
  test(`a guess already sent is refused without spending an attempt (${path})`, async ({ page, baseURL }) => {
    await open(page,baseURL,path);
    const submit = page.getByRole("button",{name:submitLabel});
    await choose(page,[secret[1],secret[0],secret[2],secret[3]]);
    await submit.click();
    await expect(page.locator(".code-history li")).toHaveCount(1);
    await submit.click();
    await expect(page.getByRole("status")).toHaveText(repeatedText);
    await expect(page.getByTestId("code-remaining")).toContainText("9/10");
    await expect(page.locator(".code-history li")).toHaveCount(1);
  });
}

test("ten failed guesses reveal the code and lock input", async ({ page, baseURL }) => {
  await page.setViewportSize({width:360,height:740});
  await open(page,baseURL);
  for (const ids of wrongGuesses(10)) {
    await choose(page,ids);
    await page.getByRole("button",{name:"Enviar palpite"}).click();
  }
  await expect(page.locator(".code-history li")).toHaveCount(10);
  await expect(page.locator(".game-result")).toContainText("Código difícil hoje");
  await expectFinishedLayout(page);
  // The page scrolls to the card that ends the round, after ten rows of history.
  await expect(page.getByTestId("result-card")).toBeInViewport();
  // The result reads the visible names: the Wikipedia note is hidden, the rest kept.
  const result = page.locator(".game-result");
  await expect(result).toContainText("Sequência secreta: Redsquare / Geenius / 1Verse / The Boyz");
  await expect(result).not.toContainText("South Korean band");
  await expect(page.getByRole("button",{name:"Enviar palpite"})).toHaveCount(0);
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});

test("progress resumes after a reload and does not replay stats", async ({ page, baseURL }) => {
  await open(page,baseURL);
  // A wrong first guess leaves the round open so reload can restore it.
  await choose(page,[secret[1],secret[0],secret[2],secret[3]]);
  await page.getByRole("button",{name:"Enviar palpite"}).click();
  await expect(page.locator(".code-history li")).toHaveCount(1);
  await reloadPersisted(page);
  await expect(page.locator("#code-groups")).toBeVisible();
  await expect(page.locator(".code-history li")).toHaveCount(1);
  await choose(page,secret);
  await page.getByRole("button",{name:"Enviar palpite"}).click();
  await expect(page.locator(".game-result")).toContainText("Você quebrou o código!");
});

test("a day without the artifact offers working retry", async ({page,baseURL}) => {
  await page.route("**/data/code-groups.daily.json",(request) => request.fulfill({status:404,body:"missing"}));
  await page.route("**/data/next/code-groups.daily.json",(request) => request.fulfill({status:404,body:"missing"}));
  await page.goto(joinBaseUrl(baseURL!,prefix + route));
  await expect(page.getByTestId("game-missing")).toContainText("ainda não foi publicado");
  await page.route("**/data/code-groups.daily.json",(request) => request.fulfill({json:artifact}));
  await page.getByTestId("game-retry").click();
  await expect(page.locator("#code-groups")).toBeVisible();
  await choose(page,secret);
  await page.getByRole("button",{name:"Enviar palpite"}).click();
  await expect(page.locator(".game-result")).toContainText("Você quebrou o código!");
});

test("English route and keyboard selection complete the same sample", async ({ page, baseURL }) => {
  await open(page,baseURL);
  await page.getByRole("link",{name:"EN, English",exact:true}).click();
  await expect(page).toHaveURL(/\/en\/code\/$/);
  await expect(page.getByRole("heading",{name:"Group code",level:1})).toBeVisible();
  await choose(page,secret,true);
  await page.getByRole("button",{name:"Submit guess"}).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".game-result")).toContainText("You cracked the code!");
  await expect(page.locator("#code-result-title")).toBeFocused();
});

test("an invalid artifact is rejected even with a valid shape", async ({page,baseURL}) => {
  await page.route("**/data/code-groups.daily.json",(request) => request.fulfill({json:{...artifact,mode:"daily"}}));
  await page.goto(joinBaseUrl(baseURL!,prefix + route));
  await expect(page.getByTestId("game-missing")).toContainText("Não foi possível carregar");
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } });
  test("touch submission solves the code", async ({page,baseURL}) => {
    await open(page,baseURL);
    await choose(page,secret);
    await page.getByRole("button",{name:"Enviar palpite"}).tap();
    await expect(page.locator(".game-result")).toContainText("Você quebrou o código!");
    await expect(page.locator(".code-slot").first()).toBeDisabled();
    await expect(page.locator(".code-chip").first()).toBeDisabled();
  });
});

for (const width of [360, 390]) {
  test(`the first guess's result line leaves the board in place at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => localStorage.setItem("kpop-quiz-consent", "rejected"));
    await open(page, baseURL);
    const history = page.getByRole("heading", { name: "Histórico de palpites" });
    await expect(history).toHaveCount(0);
    const chips = page.locator(".code-chips");
    const before = (await chips.boundingBox())!.y;
    const unused = artifact.symbols.map((symbol) => symbol.qid).filter((qid) => !secret.includes(qid));
    await choose(page, [secret[1], secret[0], unused[0]!, unused[1]!]);
    await page.getByRole("button", { name: "Enviar palpite" }).click();
    await expect(page.locator(".code-feedback")).toContainText("Tentativa 1:");
    await page.evaluate(() => scrollTo(0, 0));
    expect((await chips.boundingBox())!.y).toBe(before);
    await expect(history).toBeVisible();
  });
}

test("Desistir asks first, ends the round on the card, restores it on reload and shares the give-up", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, baseURL);
  const bar = page.locator("#code-groups .game-actions");
  await choose(page, [secret[1], secret[0], secret[2], secret[3]]);
  await bar.getByRole("button", { name: "Enviar palpite" }).click();
  await expect(page.locator(".code-history li")).toHaveCount(1);

  await bar.getByRole("button", { name: "Desistir", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Desistir da partida?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByTestId("result-card")).toHaveCount(0);

  await bar.getByRole("button", { name: "Desistir", exact: true }).click();
  await page.getByRole("button", { name: "Sim, desistir" }).click();
  const card = page.getByTestId("result-card");
  await expect(card).toBeInViewport();
  await expect(page.locator("#code-result-title")).toHaveText("Veja o código");
  await expect(page.locator("#code-result-title")).toBeFocused();
  await expect(card.getByTestId("result-card-score")).toHaveText(/^X\/10/);
  await expect(bar.getByRole("button", { name: "Desistir", exact: true })).toHaveCount(0);
  const panel = await page.locator(".code-result").evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.backgroundColor, style.boxShadow, style.borderTopWidth, style.paddingTop];
  });
  expect(panel).toEqual(["rgba(0, 0, 0, 0)", "none", "0px", "0px"]);

  await crossGuard(page, RESULT_GUARD_MS + 50);
  await page.getByTestId("end-actions-share").click();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  expect(shared.split("\n")[1]).toBe("Código não descoberto: desisti.");
  expect(shared).toContain("Tentativa: 1");

  await reloadPersisted(page);
  await expect(page.locator("#code-result-title")).toHaveText("Veja o código");
  await expect(page.locator("#code-result-title")).not.toBeFocused();
  await expect(page.locator(".code-history li")).toHaveCount(1);
  await expect(page.locator("#code-groups .game-actions").getByRole("button", { name: "Desistir", exact: true })).toHaveCount(0);
  const stats = await page.evaluate(() => JSON.parse(localStorage.getItem("kpop-player-stats-v1") ?? "{}").games?.code);
  expect(stats).toMatchObject({ played: 1, won: 0 });
});
