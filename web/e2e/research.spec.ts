import { test, expect, type Page } from "@playwright/test";

async function openDetails(page: Page, title: string) {
  const section = page.locator("section.research-view").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  const details = section.locator("details.research-details");
  if (await details.getAttribute("open") === null) {
    await details.locator("summary").press("Enter");
    await expect(details).toHaveAttribute("open", "");
  }
}

async function openResearch(page: Page) {
  await page.getByRole("navigation", { name: "Echelon" }).getByRole("link", { name: "Research", exact: true }).click();
  await expect(page.getByRole("button", { name: "Leaderboard" })).toBeVisible();
}

test("Laboratory fetches each research dataset only when its view opens", async ({ page }) => {
  const requested:string[]=[];
  page.on("request",(request)=>{if(request.url().includes("/research/")) requested.push(new URL(request.url()).pathname);});
  await page.goto("/");
  await page.getByRole("link",{name:"AI Arena",exact:true}).click();
  await expect(page.getByRole("region",{name:"Live AI Arena"})).toBeVisible();
  expect(requested).toEqual([]);
  await page.getByRole("button",{name:"Recorded battles"}).click();
  await expect(page.locator("svg[aria-label='Command battlefield']")).toBeVisible();
  expect(requested).toEqual(["/research/balanced_vs_cem.json"]);
  // The Arena is one navigation level; the research views live under the header's Research.
  await openResearch(page);
  await page.getByRole("button",{name:"Leaderboard"}).click();
  await openDetails(page, "Head to head");
  await expect(page.getByText("ppo_a0",{exact:true}).first()).toBeVisible();
  expect(requested).toContain("/research/tournament_mixed_v1.json");
  expect(requested).toContain("/research/command_final_summary_v1.json");
  expect(requested).not.toContain("/research/command_final_battles_v1.json");
  await expect(page.getByRole("heading",{name:"The final AI tournament"})).toBeVisible();
  await expect(page.getByText("31.1%", { exact: true })).toBeHidden();
  await openDetails(page, "The final AI tournament");
  await expect(page.getByRole("link", { name: "Download every battle row" })).toBeVisible();
  await expect(page.getByText("31.1%",{exact:true})).toBeVisible();
  await page.screenshot({path:"../docs/phase21_frozen_final.png",fullPage:true});
  expect(requested).not.toContain("/research/ppo_development_v1.json");
  await page.getByRole("button",{name:"Research Lab",exact:true}).click();
  await openDetails(page, "Can AI learn from the result alone?");
  await expect(page.getByRole("img",{name:/Development score/})).toBeVisible();
  expect(requested).toContain("/research/ppo_development_v1.json");
  expect(requested).toContain("/research/architecture_dev_v1.json");
  expect(requested).toContain("/research/advanced_curves_v1.json");
  expect(requested).toContain("/research/reward_shaping_curves_v1.json");
  expect(requested).toContain("/research/selfplay_v2_curves_v1.json");
  expect(requested).toContain("/research/entity_advanced_curves_v1.json");
  expect(requested).toContain("/research/entity_architecture_25k_v1.json");
  expect(requested).toContain("/research/size_transfer_v1.json");
  await expect(page.getByRole("heading",{name:"Does more practice make AI better?"})).toBeVisible();
  await openDetails(page, "Does more practice make AI better?");
  await expect(page.getByText("100,032",{exact:true}).first()).toBeVisible();
  await expect(page.getByRole("heading",{name:"Do hints during battle help AI learn?"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"AI learning by fighting itself"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Which AI understands the battlefield better?"})).toBeVisible();
  await openDetails(page, "Which AI understands the battlefield better?");
  await expect(page.getByText("-17.3%",{exact:true})).toBeVisible();
  await page.screenshot({path:"../docs/phase20_entity_25k.png",fullPage:true});
  await openDetails(page, "AI learning by fighting itself");
  await expect(page.getByText("18.3%",{exact:true}).first()).toBeVisible();
  await page.screenshot({path:"../docs/phase20_selfplay_v2.png",fullPage:true});
  await openDetails(page, "Do hints during battle help AI learn?");
  await expect(page.getByRole("img",{name:/Episode return, last 100 episodes across shaped-reward/})).toBeVisible();
  await page.screenshot({path:"../docs/phase20_reward_shaping.png",fullPage:true});
  await page.screenshot({path:"../docs/phase20_experiments_100k.png",fullPage:true});
  await expect(page.getByRole("heading",{name:"Can a small-army general command a bigger army?"})).toBeVisible();
  await openDetails(page, "Can a small-army general command a bigger army?");
  await expect(page.getByText("0.0%",{exact:true}).first()).toBeVisible();
  await page.screenshot({path:"../docs/phase20_size_transfer.png",fullPage:true});
  await page.getByLabel("Training metric",{exact:true}).selectOption("value_loss");
  await expect(page.getByRole("img",{name:/Value loss across all recorded training rollouts/})).toBeVisible();
  await page.getByRole("button",{name:"Model registry"}).click();
  await expect(page.getByText("Command CEM candidate general")).toBeVisible();
  expect(requested).toContain("/research/model_registry_v3.json");
  await page.getByRole("button",{name:"Leaderboard"}).click();
  expect(requested.filter((path)=>path==="/research/tournament_mixed_v1.json")).toHaveLength(1);
});

test("research laboratory loads real artifacts and archived Arena battle", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link",{name:"AI Arena",exact:true}).click();
  await expect(page.getByRole("heading", { name: "AI Arena", exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "AI Overview", exact: true })).toHaveCount(0);
  await openResearch(page);
  await expect(page.getByRole("heading", { name: "Can AI learn to command an army?" })).toBeVisible();
  await expect(page.getByRole("region", { name: "AI Overview" })).toContainText("verified replay, not live inference");
  await page.getByRole("navigation", { name: "Echelon" }).getByRole("link", { name: "AI Arena", exact: true }).click();
  await page.getByRole("button", { name: "Recorded battles" }).click();
  await expect(page.getByRole("heading", { name: "Recorded AI battles" })).toBeVisible();
  await expect(page.locator("svg[aria-label='Command battlefield']")).toBeVisible();
  await page.screenshot({ path: "../docs/phase18_arena.png", fullPage: true });
  await openResearch(page);
  await page.getByRole("button", { name: "Leaderboard" }).click();
  await openDetails(page, "Head to head");
  await expect(page.getByText("ppo_a0", { exact: true }).first()).toBeVisible();
  await page.getByLabel("Leaderboard map").selectOption("ridge_forest");
  await page.screenshot({ path: "../docs/phase18_leaderboard.png", fullPage: true });
  await page.getByRole("button", { name: "Research Lab", exact: true }).click();
  await openDetails(page, "Can AI learn from the result alone?");
  await expect(page.getByRole("img", { name: /Development score/ })).toBeVisible();
  await expect(page.getByText("command-ppo-a-seed0-8k")).toBeVisible();
  await expect(page.getByRole("heading", { name: "An early test of how AI reads the field" })).toBeVisible();
  await page.screenshot({ path: "../docs/phase18_experiments.png", fullPage: true });
  await page.getByRole("button", { name: "Model registry" }).click();
  await expect(page.getByText("Command CEM candidate general")).toBeVisible();
  await page.getByRole("button", { name: /Command PPO-B seed 1/ }).click();
  await openDetails(page, "Meet the AI generals");
  await expect(page.getByRole("link", { name: "Verified ONNX policy in source" })).toBeVisible();
  await expect(page.getByText("Local opt-in", { exact: true })).toBeVisible();
  await page.mouse.move(1390, 400);
  await page.screenshot({ path: "../docs/phase18_registry.png", fullPage: true });
});

test("live Arena runs a server-authoritative scripted match and downloads its verified recording", async ({page}) => {
  await page.goto("/");
  await page.getByRole("link",{name:"AI Arena",exact:true}).click();
  await expect(page.getByRole("region",{name:"Live AI Arena"})).toBeVisible();
  await page.getByLabel("Arena map").selectOption("ridge_forest");
  await page.getByLabel("Arena seed").fill("23");
  await page.getByRole("button",{name:"Start live battle"}).click();
  await expect(page.getByText(/Tick 0 · decisions 0\/0/)).toBeVisible();
  await page.getByRole("button",{name:"Pause",exact:true}).click();
  await expect(page.getByRole("button",{name:"Resume",exact:true})).toBeVisible();
  await page.getByLabel("Live Arena speed").selectOption("4");
  await page.getByRole("button",{name:"Resume",exact:true}).click();
  await expect(page.getByText(/Tick [1-9][0-9]* · decisions/)).toBeVisible();
  await page.screenshot({path:"../docs/phase21_live_arena.png",fullPage:true});
  await expect(page.getByRole("button",{name:"Download verified recording"})).toBeVisible({timeout:30000});
  const downloadPromise=page.waitForEvent("download");
  await page.getByRole("button",{name:"Download verified recording"}).click();
  const download=await downloadPromise;
  expect(download.suggestedFilename()).toBe("echelon-arena-23.json");
});

test("opt-in learned generals compete live and produce a verified recording", async ({page,request}) => {
  const config=await (await request.get("/api/config")).json() as {arena_agents?:string[]};
  test.skip(!config.arena_agents?.includes("ppo_fixed_seed1_50k"),"Optional ONNX runtime is disabled");
  await page.goto("/");
  await page.getByRole("link",{name:"AI Arena",exact:true}).click();
  await page.getByLabel("Blue Arena general").selectOption("ppo_fixed_seed1_50k");
  await page.getByLabel("Red Arena general").selectOption("ppo_mixed_seed1_50k");
  await expect(page.getByRole("option",{name:"8 vs 8"})).toBeDisabled();
  await page.getByRole("button",{name:"Start live battle"}).click();
  await page.getByLabel("Live Arena speed").selectOption("4");
  await expect(page.getByRole("button",{name:"Download verified recording"})).toBeVisible({timeout:30000});
  await expect(page.getByText(/The completed recording passed server verification/)).toBeVisible();
});
