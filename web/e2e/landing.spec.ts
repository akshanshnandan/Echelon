import { test, expect } from "@playwright/test";

test("homepage shows gameplay and routes to Arena and research", async ({page}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Echelon | Field Command");
  await expect(page.getByRole("heading", {name:"Echelon"})).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Main menu" });
  // Exactly the six homepage destinations, PLAY first; no duplicate Play anywhere in the menu.
  await expect(menu.getByRole("link").or(menu.getByRole("button"))).toHaveText(
    ["Play", "Campaign", "Multiplayer", "AI Arena", "Replays", "Settings"], { ignoreCase: true });
  await expect(menu.getByRole("link", {name:"Multiplayer"})).toHaveAttribute("href", "./multiplayer.html");
  // PLAY opens a choice; Quick Battle needs no recruitment.
  await menu.getByRole("button", {name:"Play", exact:true}).click();
  const play = page.getByRole("dialog", {name:"Choose your battle"});
  await expect(play.getByRole("link", {name:"Quick Battle"})).toHaveAttribute("href", "./field-command.html?quick=1");
  await expect(play.getByRole("link", {name:"Custom Battle"})).toHaveAttribute("href", "./field-command.html?army=custom");
  await expect(play.getByRole("link", {name:"Field Training"})).toHaveAttribute("href", "./field-command.html?training=1");
  await play.getByRole("button", {name:"Close", exact:true}).click();
  await page.getByRole("button", {name:"Field Manual", exact:true}).click();
  await expect(page.getByRole("dialog", {name:"Field Manual"})).toContainText("Formation handbook");
  await page.getByRole("dialog", {name:"Field Manual"}).getByRole("button", {name:"Close", exact:true}).click();
  const preview = (await page.locator('meta[property="og:image"]').getAttribute("content"))!;
  expect((await page.request.get(new URL(preview).pathname)).ok()).toBe(true);
  expect((await page.request.get("/favicon.svg")).ok()).toBe(true);
  await menu.getByRole("link", {name:"AI Arena", exact:true}).click();
  await expect(page.getByRole("heading", {level:1, name:"AI Arena", exact:true})).toBeVisible();
  const header = page.getByRole("navigation", {name:"Echelon", exact:true});
  await expect(header.getByRole("link", {name:"AI Arena"})).toHaveAttribute("aria-current", "page");
  await header.getByRole("link", {name:"Research", exact:true}).click();
  await expect(page.getByRole("heading", {name:"Can AI learn to command an army?"})).toBeVisible();
  const overview = page.getByRole("region", {name:"AI Overview"});
  await expect(overview.getByRole("heading", {name:"Generals by design and by experience"})).toBeVisible();
  await expect(overview.locator(".dossier-record dd").filter({hasText:"70 of 72"})).toContainText("62 of 64 distinct");
  await page.getByRole("button", {name:"Open Research Lab"}).click();
  const study = page.locator("section.research-view").filter({
    has: page.getByRole("heading", {name:"Can AI learn from the result alone?"}),
  });
  await study.getByText("Technical Details", {exact:true}).click();
  await expect(study.getByRole("img", {name:/Development score/})).toBeVisible({ timeout: 15_000 });
});

test("mobile landing keeps the menu and the accessible trailer within the viewport", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const nav = page.getByRole("navigation", { name: "Main menu" });
  await expect(nav.getByRole("button", { name: "Play", exact: true })).toBeInViewport();
  for (const name of ["Campaign", "Multiplayer", "AI Arena"]) {
    await expect(nav.getByRole("link", { name, exact: true })).toBeInViewport();
  }
  await page.getByRole("button", {name:"Watch trailer", exact:true}).click();
  const trailer = page.getByLabel("Field Command gameplay trailer");
  await expect(trailer).toBeVisible();
  await expect.poll(() => trailer.evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThan(1);
  const metadata = await trailer.evaluate((node: HTMLVideoElement) => ({seconds:node.duration, captions:node.textTracks.length}));
  expect(metadata.seconds).toBeGreaterThanOrEqual(25);
  expect(metadata.seconds).toBeLessThanOrEqual(35);
  expect(metadata.captions).toBe(1);
  await page.getByRole("dialog", {name:"Gameplay trailer"}).getByRole("button", {name:"Close", exact:true}).click();
  await nav.getByRole("button", {name:"Play", exact:true}).click();
  await page.getByRole("dialog", {name:"Choose your battle"}).getByRole("link", {name:"Quick Battle", exact:true}).click();
  await page.getByRole("button", {name:"Continue to deployment"}).click();
  await expect(page.getByRole("button", {name:"Begin Battle"})).toBeVisible();
});
