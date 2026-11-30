import { test, expect } from "@playwright/test";

test("homepage uses a recorded battle and routes to Arena and research", async ({page}) => {
  await page.goto("/");
  await expect(page.getByText("RECORDED BATTLE", {exact:true})).toBeVisible();
  await expect(page.locator(".landing-battle svg[aria-label='Command battlefield']")).toBeVisible();
  await expect(page.getByRole("link", {name:/GitHub/})).toBeVisible();
  await page.screenshot({path:"../docs/phase18_landing.png",fullPage:true});
  await page.getByRole("button", {name:/Watch AI Arena/}).click();
  await expect(page.getByRole("heading", {name:"Recorded AI battles"})).toBeVisible();
  await page.getByRole("button", {name:"Home"}).click();
  await page.getByRole("button", {name:/Explore research/}).click();
  await expect(page.getByRole("img", {name:/Development score/})).toBeVisible();
});
