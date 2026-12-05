import { test, expect } from "@playwright/test";

test("homepage shows gameplay and routes to Arena and research", async ({page}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Echelon | Field Command");
  await expect(page.getByRole("heading", {name:"Echelon"})).toBeVisible();
  await expect(page.getByRole("link", {name:"Play against AI"})).toHaveAttribute("href", "./field-command.html?quick=1");
  await expect(page.getByRole("link", {name:"Build an army"})).toHaveAttribute("href", "./field-command.html?army=custom");
  await page.getByRole("button", {name:"Field Manual", exact:true}).click();
  await expect(page.getByRole("dialog", {name:"Field Manual"})).toContainText("Formation handbook");
  await page.getByRole("button", {name:"Close", exact:true}).click();
  const preview = (await page.locator('meta[property="og:image"]').getAttribute("content"))!;
  expect((await page.request.get(new URL(preview).pathname)).ok()).toBe(true);
  expect((await page.request.get("/favicon.svg")).ok()).toBe(true);
  await page.getByRole("button", {name:/Watch AI generals compete/}).click();
  await expect(page.getByRole("heading", {name:"Live AI Arena"})).toBeVisible();
  await page.getByRole("button", {name:"Research", exact:true}).click();
  await expect(page.getByRole("heading", {name:"Can AI learn to command an army?"})).toBeVisible();
  const study = page.locator("section.research-view").filter({
    has: page.getByRole("heading", {name:"Can AI learn from the result alone?"}),
  });
  await study.getByText("Technical Details", {exact:true}).click();
  await expect(study.getByRole("img", {name:/Development score/})).toBeVisible({ timeout: 15_000 });
});

test("mobile landing keeps play and the accessible trailer within the viewport", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const nav = page.getByRole("navigation", { name: "Game menu" });
  for (const name of [/Watch AI generals compete/, "Learn about Echelon"]) {
    await expect(nav.getByRole("button", { name, exact: typeof name === "string" })).toBeInViewport();
  }
  await expect(page.getByRole("link", {name:"Play against AI"})).toBeVisible();
  await page.getByRole("button", {name:/Watch trailer/}).click();
  const trailer = page.getByLabel("Field Command gameplay trailer");
  await expect(trailer).toBeVisible();
  await expect.poll(() => trailer.evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThan(1);
  const metadata = await trailer.evaluate((node: HTMLVideoElement) => ({seconds:node.duration, captions:node.textTracks.length}));
  expect(metadata.seconds).toBeGreaterThanOrEqual(25);
  expect(metadata.seconds).toBeLessThanOrEqual(35);
  expect(metadata.captions).toBe(1);
  await page.getByRole("button", {name:"Close", exact:true}).click();
  await page.getByRole("link", {name:"Play against AI",exact:true}).click();
  await page.getByRole("button", {name:"Continue to deployment"}).click();
  await expect(page.getByRole("button", {name:"Begin Battle"})).toBeVisible();
});
