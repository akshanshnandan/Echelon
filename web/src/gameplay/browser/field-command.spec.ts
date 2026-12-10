import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

function battlefield(page: Page) { return page.getByLabel("Crossroads battlefield"); }

// Custom Battle is staged since M4: battlefield -> recruit -> review & deploy.
async function toRecruitment(page: Page) {
  await page.getByRole("button", { name: "Continue to recruitment" }).click();
}
async function deployFromRecruitment(page: Page) {
  await page.getByRole("button", { name: "Review army", exact: true }).click();
  await page.getByRole("button", { name: "Deploy Army" }).click();
}
function ledger(page: Page) { return page.locator("#army-ledger"); }

test.beforeEach(async ({ page }, testInfo) => {
  if (!testInfo.tags.includes("@beginner")) {
    // These regression flows exercise the full command deck (queued orders,
    // formation controls, inspection details), which is Commander Mode since
    // M3. Simple Mode is covered by e2e/interface-mode.spec.ts and the
    // @beginner flows below.
    await page.addInitScript(() => {
      localStorage.setItem("field-briefing-dismissed", "true");
      localStorage.setItem("echelon-interface-mode", "commander");
    });
  }
});

test.describe("localhost V2 preview", () => {
test.skip(!!process.env.FIELD_BASE_URL, "The production build intentionally disables the local V2 preview.");

test("local v5 preview exposes formation controls while the default battle remains v3", async ({ page }) => {
  await page.goto("/field-command.html?quick=1");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.locator(".field-menu-panel")).toBeVisible();
  await expect(page.locator(".field-experimental-badge")).toHaveCount(0);
  await page.goto("/field-command.html?quick=1&v2preview=1");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.locator(".field-experimental-badge")).toHaveText(/Experimental tactical rules/);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  await page.locator(".field-formation-controls summary").click();
  await page.getByRole("button", { name: "Column", exact: true }).click();
  await expect(page.getByText("Changing to column", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Bayonet", exact: true })).toBeVisible();
});

test("distant column bayonet targeting prepares an approach without rejection", async ({ page }) => {
  await page.goto("/field-command.html?quick=1&v2preview=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  await page.locator(".field-formation-controls summary").click();
  await page.getByRole("button", { name: "Column", exact: true }).click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("Column formation", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Bayonet", exact: true }).click();
  await page.getByRole("region", { name: "Charge targets" }).getByRole("button", { name: /Approach/ }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Approaching target" })).toBeVisible();
  await expect(page.getByText("Approaching for bayonet charge", { exact: false }).first()).toBeVisible();
});

// WebGL under a loaded machine can starve requestAnimationFrame and Playwright's stability checks;
// run this one when the machine is quiet (verifier-2 #541.5).
test("3D battlefield keeps one order menu open, closes it on Escape and changes formation", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/field-command.html?quick=1&v2preview=1&renderer=3d-low");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  const tactics = page.locator(".battle-command-deck details", { has: page.locator("summary", { hasText: "Tactics" }) });
  const formation = page.locator(".field-formation-controls details");
  await tactics.locator("summary").click();
  await expect(tactics).toHaveAttribute("open", "");
  await formation.locator("summary").click();
  await expect(formation).toHaveAttribute("open", "");
  await expect(tactics).not.toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  await expect(formation).not.toHaveAttribute("open", "");
  // The first Escape only closed the menu; the regiment is still selected.
  await expect(page.locator(".field-formation-controls")).toBeVisible();
  await formation.locator("summary").click();
  await page.getByRole("button", { name: "Column", exact: true }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("Column formation", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => "__echelon3d" in window)).toBe(true);
});
});

test("cinematic controls restore the HUD and the audio bus falls quiet on pause", async ({ page }) => {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (this: AudioNode, destination: AudioNode | AudioParam, ...ports: number[]) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser();
        const probe = window as Window & { fieldAudioPeak?: () => number };
        Reflect.apply(connect, this, [meter]);
        probe.fieldAudioPeak = () => {
          const data = new Float32Array(meter.fftSize);
          meter.getFloatTimeDomainData(data);
          return data.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
        };
      }
      return Reflect.apply(connect, this, [destination, ...ports]);
    } as typeof AudioNode.prototype.connect;
  });
  await page.goto("/field-command.html?quick=1");
  await page.locator(".field-camera summary").click();
  await page.getByRole("button", { name: "Reduced effects" }).click();
  await expect(page.getByRole("button", { name: "Reduced effects" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.locator(".field-camera summary").click();
  await expect(page.getByRole("button", { name: "Reduced effects" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Cinematic", exact: true }).click();
  await page.getByRole("button", { name: "Hide HUD" }).click();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeHidden();
  await page.getByRole("button", { name: "Show HUD" }).click();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  const peak = () => page.evaluate(() => (window as Window & { fieldAudioPeak?: () => number }).fieldAudioPeak?.() ?? 0);
  await expect.poll(peak).toBeGreaterThan(.001);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(peak).toBeLessThan(.001);
});
async function reducePaintFrequency(page: Page) {
  // The simulated clock still drives the real battle loop. Fewer paints keep
  // full-battle checks practical on software-rendered CI browsers.
  await page.evaluate(() => {
    window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 80);
    window.cancelAnimationFrame = id => window.clearTimeout(id);
  });
}
async function coordinate(page: Page, x: number, y: number, width = 108, height = 64) {
  const rect = (await battlefield(page).boundingBox())!;
  const scale = Math.min(rect.width / width, rect.height / height);
  return { x: rect.x + (rect.width - width * scale) / 2 + x * scale, y: rect.y + (rect.height - height * scale) / 2 + y * scale };
}

test("deploys, groups, queues paused orders, and navigates the report and replay", async ({ page }) => {
  test.setTimeout(120_000);
  // Fast-forward real browser animation frames while retaining the game's fixed-step clock.
  await page.clock.install();
  await page.goto("/field-command.html?army=custom");
  await reducePaintFrequency(page);
  await page.getByRole("button", { name: "Quick Battle" }).click();
  await expect(page.getByLabel("Battle speed")).toHaveValue("0.25");
  const a = await coordinate(page, 7, 8);
  const b = await coordinate(page, 17, 28);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y); await page.mouse.up();
  await expect(page.getByText("2 formations selected")).toBeVisible();
  await page.keyboard.press("Control+1");
  await page.keyboard.press("Escape");
  await page.keyboard.press("1");
  await expect(page.getByText("2 formations selected")).toBeVisible();
  const invalid = await coordinate(page, 55, 20);
  await page.mouse.click(invalid.x, invalid.y, { button: "right" });
  await expect(page.getByRole("status")).toContainText("inside the blue zone");
  const deployment = await coordinate(page, 22, 20);
  await page.mouse.click(deployment.x, deployment.y, { button: "right" });
  await expect(page.getByText(/inside the blue zone, clear/)).toHaveCount(0);
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.keyboard.press("Space");
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  const first = await coordinate(page, 22, 14);
  await page.mouse.click(first.x, first.y);
  const destination = await coordinate(page, 54, 32);
  await page.mouse.click(destination.x, destination.y, { button: "right" });
  await page.keyboard.down("Shift");
  const next = await coordinate(page, 58, 35);
  await page.mouse.click(next.x, next.y, { button: "right" });
  await page.keyboard.up("Shift");
  await expect(page.getByText(/2 orders/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /1\. Line infantry/ }).click();
  await expect(page.getByText(/2 orders/)).toBeVisible();
  await page.locator(".battle-more-orders summary").click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/0 orders/)).toBeVisible();
  await page.mouse.click(destination.x, destination.y, { button: "right" });
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // The engine clamps suspended tabs, so supply each animation frame while advancing time.
  await page.clock.runFor(45_000);
  await expect(page.getByText(/After-action report/)).toBeVisible();
  await expect(page.getByRole("term").filter({ hasText: "Enemy killed" })).toHaveCount(2);
  await expect(page.getByRole("term").filter({ hasText: "Enemy wounded" })).toHaveCount(2);
  const feedback: unknown[] = [];
  await page.route("**/api/feedback", async route => {
    feedback.push(route.request().postDataJSON());
    await route.fulfill({ json: { status: "ok" } });
  });
  await page.getByRole("radio", { name: "Rate 4 out of 5" }).check();
  expect(feedback).toEqual([]);
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByText("Thanks for rating this battle.")).toBeVisible();
  expect(feedback).toEqual([{ rating: 4, category: "gameplay" }]);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Report" }).click();
  expect((await download).suggestedFilename()).toBe("field-command-report.json");
  const exported = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Replay" }).click();
  const replayFile = await (await exported).path();
  await page.getByRole("button", { name: "Share Challenge" }).click();
  const link = await page.getByRole("textbox").inputValue();
  expect(link).toContain("challenge=");
  await page.getByRole("button", { name: "Watch Replay" }).click();
  await page.getByRole("button", { name: "+5s" }).click();
  await expect(page.getByLabel("Replay position")).toHaveValue("25");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Report" }).click();
  await expect(page.getByText("Thanks for rating this battle.")).toBeVisible();
  await page.getByRole("button", { name: "Change army" }).click();
  await page.getByText("Replay import", { exact: true }).click();
  await page.getByLabel("Open Replay").setInputFiles(replayFile);
  await expect(page.getByLabel("Replay position")).toBeVisible();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Change army" }).click();
  await page.goto(link);
  await expect(page.getByRole("button", { name: "Deploy Army" })).toBeEnabled();
  await page.getByRole("button", { name: "Deploy Army" }).click();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeVisible();
});

test("replaces a draft slot and zooms around the formation under the pointer", async ({ page }) => {
  await page.goto("/field-command.html?army=custom");
  await toRecruitment(page);
  await ledger(page).getByRole("button", { name: /^1\. Line infantry/ }).click();
  await page.getByRole("button", { name: /^Replace with Pikemen/ }).click();
  await expect(ledger(page).getByRole("button", { name: /^1\. Pikemen/ })).toBeVisible();
  await expect(ledger(page).getByText("4/4", { exact: true })).toBeVisible();
  await deployFromRecruitment(page);
  const formation = await coordinate(page, 12, 12.8);
  await page.mouse.move(formation.x, formation.y);
  await page.mouse.wheel(0, -180);
  await page.mouse.click(formation.x, formation.y);
  await expect(page.getByRole("button", { name: /1\. Pikemen/ })).toHaveAttribute("aria-pressed", "true");
});

test("offers a rematch and persists audio settings", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.goto("/field-command.html?army=custom");
  await reducePaintFrequency(page);
  await page.getByRole("button", { name: "Quick Battle" }).click();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Mute", exact: true }).click();
  await page.getByRole("button", { name: "Music", exact: true }).click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.clock.runFor(47_000);
  await page.getByRole("button", { name: "Rematch" }).click();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeVisible();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("button", { name: "Unmute", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("uses touch selection, deployment and training at a phone viewport", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.addInitScript(() => localStorage.setItem("echelon-interface-mode", "commander"));
  await page.goto(new URL("/field-command.html", baseURL).href);
  await page.getByRole("button", { name: "Field Training" }).tap();
  await page.getByRole("button", { name: "Continue to deployment" }).tap();
  await page.locator(".field-camera summary").tap();
  await page.getByRole("button", { name: "Fit", exact: true }).tap();
  expect(await page.locator(".field-roster button").first().evaluate(button => {
    const label = button.querySelector("span:not([aria-hidden])")!;
    return label.getBoundingClientRect().right <= button.getBoundingClientRect().right;
  })).toBe(true);
  await page.getByRole("button", { name: /1\. Line infantry/ }).tap();
  await page.getByRole("button", { name: "Order", exact: true }).tap();
  const point = await coordinate(page, 21, 12);
  await page.touchscreen.tap(point.x, point.y);
  await expect(page.getByText(/Select several formations/)).toBeVisible();
  const canvas = (await battlefield(page).boundingBox())!;
  expect(canvas.height).toBeGreaterThan(520);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const cavalry = page.getByRole("button", { name: /4\. Heavy cavalry/ });
  await cavalry.tap();
  await page.getByRole("button", { name: "Begin Battle" }).tap();
  await page.getByRole("button", { name: "Pause", exact: true }).tap();
  const charge = page.getByRole("button", { name: "Charge", exact: true });
  await charge.tap();
  const friendly = await coordinate(page, 12, 25.6);
  await page.touchscreen.tap(friendly.x, friendly.y);
  await expect(charge).toHaveCount(0);
  await expect(page.getByRole("button", { name: /2\. Pikemen/ })).toHaveAttribute("aria-pressed", "true");
  await cavalry.tap();
  await charge.tap();
  const enemy = await coordinate(page, 96, 12.8);
  await page.touchscreen.tap(enemy.x, enemy.y);
  await expect(cavalry).toContainText("Charging");
  await page.getByRole("button", { name: "Retreat", exact: true }).tap();
  const fallback = await coordinate(page, 9, 50);
  await page.touchscreen.tap(fallback.x, fallback.y);
  await expect(cavalry).toContainText("Withdrawing");
  await page.close();
});

test("keeps the grand battlefield and controls in the viewport", async ({ page }) => {
  await page.goto("/field-command.html?army=custom");
  await page.getByRole("button", { name: /^15 regiments/ }).click();
  await page.getByRole("button", { name: "Quick Battle" }).click();
  const rect = (await battlefield(page).boundingBox())!;
  expect(rect.x).toBe(0);
  expect(rect.width).toBe(1280);
  expect(await page.evaluate(() => document.querySelector(".field-battle")!.scrollWidth)).toBe(1280);
  await page.getByRole("button", { name: "Select all" }).click();
  await expect(page.getByText("15 formations selected")).toBeVisible();
  await page.getByLabel("Battle speed").selectOption("2");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  const target = await coordinate(page, 76, 53, 152, 106);
  await page.mouse.click(target.x, target.y, { button: "right" });
  const intervals = await page.evaluate(() => new Promise<number[]>(resolve => {
    const samples: number[] = [];
    let last = 0;
    const frame = (now: number) => {
      if (last) samples.push(now - last);
      last = now;
      if (samples.length === 120) resolve(samples);
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }));
  const mean = intervals.reduce((sum, ms) => sum + ms, 0) / intervals.length;
  console.info("15v15 moving formations", { fps: +(1000 / mean).toFixed(1),
    p95Ms: +intervals.sort((a, b) => a - b)[114].toFixed(1) });
});

test("keeps a saved army and mixer settings across reload and opens Orchard Vale", async ({ page }) => {
  await page.goto("/field-command.html?army=custom");
  await page.getByText("Saved armies", { exact: true }).click();
  await page.getByLabel("Army name").fill("Orchard company");
  await page.getByRole("button", { name: "Save Army" }).click();
  await page.reload();
  await page.getByRole("group", { name: "Battlefield" }).getByRole("button", { name: /Orchard Vale/ }).click();
  await toRecruitment(page);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByText("Saved armies", { exact: true }).click();
  await page.getByRole("button", { name: "Orchard company", exact: true }).click();
  await expect(ledger(page).locator(".recruit-limits")).toContainText("4/4 regiments");
  await deployFromRecruitment(page);
  await expect(page.getByLabel("Orchard Vale battlefield")).toBeVisible();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Mix", exact: true }).click();
  const effects = page.getByRole("slider", { name: "effects level" });
  await effects.fill("0.35");
  await page.reload();
  await page.getByRole("button", { name: "Quick Battle" }).click();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Mix", exact: true }).click();
  await expect(effects).toHaveValue("0.35");
});

for (const version of ["v1", "v2"]) test(`opens a ${version} challenge and verifies its exported recording`, async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  const army = ["line", "pike", "archer", "heavy"];
  const challenge = Buffer.from(JSON.stringify({ version: `field-command-${version}`, setup: {
    size: 4, budget: 460, blue: army, red: army, difficulty: "Cadet",
  } })).toString("base64");
  await page.goto(`/field-command.html?challenge=${encodeURIComponent(challenge)}`);
  await reducePaintFrequency(page);
  await expect(page.getByText(`Shared challenge \u00b7 Field Command ${version}`, { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Deploy Army" }).click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.clock.runFor(47_000);
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Replay" }).click();
  const file = await (await saved).path();
  const recording = JSON.parse(await readFile(file, "utf8"));
  expect(recording.version).toBe(`field-command-${version}`);
  await page.getByRole("button", { name: "Change army" }).click();
  await page.getByText("Replay import", { exact: true }).click();
  await page.getByLabel("Open Replay").setInputFiles(file);
  await expect(page.getByLabel("Replay position")).toBeVisible();
});

test("menu audio opts in by keyboard and persists without motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/field-command.html?army=custom");
  // Menu cues are off by default. The opt-in is the engraved horn in the global header (and Settings);
  // the old "Menu audio" disclosure left with the per-route headers. One name; aria-pressed is the state.
  const horn = page.getByRole("button", { name: "Interface sounds", exact: true });
  await expect(horn).toHaveAttribute("aria-pressed", "false");
  await horn.focus();
  await page.keyboard.press("Space");
  await expect(horn).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(horn).toHaveAttribute("aria-pressed", "true");
  await horn.click();
  await expect(horn).toHaveAttribute("aria-pressed", "false");
  // The primary stage action is the first parchment button a recruit reaches.
  const next = page.getByRole("button", { name: "Continue to recruitment" });
  await next.scrollIntoViewIfNeeded();
  await expect(next).toBeInViewport({ ratio: .95 });
  expect(await next.evaluate(node => parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThan(.001);
});

test("inspects enemy formations read-only and pans the minimap by keyboard", async ({ page }) => {
  await page.goto("/field-command.html?quick=1");
  const enemy = await coordinate(page, 96, 12.8);
  await page.mouse.click(enemy.x, enemy.y);
  await expect(page.locator(".battle-command-deck [data-army=red]")).toContainText("Enemy observation");
  await expect(page.getByRole("button", { name: "Order", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Charge", exact: true })).toHaveCount(0);
  const mini = page.getByRole("button", { name: /Minimap/ });
  const sight = mini.locator("svg rect").last();
  const original = await sight.getAttribute("x");
  await mini.focus();
  await page.keyboard.press("ArrowRight");
  await expect(sight).not.toHaveAttribute("x", original!);
  await page.keyboard.press("Escape");
  await expect(page.locator(".battle-command-deck [data-army=red]")).toHaveCount(0);
});

test("recruits an asymmetric v3 army and verifies charge and withdrawal playback", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.goto("/field-command.html?army=custom");
  await reducePaintFrequency(page);
  // Deploy Army lives on the (still hidden) review stage until Review army.
  const deploy = page.locator("#deploy-army");
  await toRecruitment(page);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(deploy).toBeDisabled();
  await page.getByRole("tab", { name: "Cavalry" }).click();
  await page.getByRole("button", { name: /^Recruit Light cavalry/ }).click();
  await page.getByRole("tab", { name: "Infantry" }).click();
  await expect(deploy).toBeEnabled();
  await page.getByRole("button", { name: /^Recruit Line infantry/ }).click();
  await expect(ledger(page).locator(".recruit-limits")).toContainText("2/4 regiments");
  await page.getByText("Saved armies", { exact: true }).click();
  await page.getByRole("textbox", { name: "Army name" }).fill("Flying column");
  await page.getByRole("button", { name: "Save Army", exact: true }).click();
  await page.reload();
  await reducePaintFrequency(page);
  await page.getByText("Saved armies", { exact: true }).click();
  await page.getByRole("button", { name: "Flying column", exact: true }).click();
  await page.getByRole("button", { name: "Review army", exact: true }).click();
  await expect(page.locator("#army-review [data-side=red]")).toContainText("4 regiments");
  await deploy.click();

  const cavalry = page.getByRole("button", { name: /1\. Light cavalry/ });
  const charge = page.getByRole("button", { name: "Charge", exact: true });
  const retreat = page.getByRole("button", { name: "Retreat", exact: true });
  await cavalry.click();
  const placement = await coordinate(page, 21, 21);
  await page.mouse.click(placement.x, placement.y, { button: "right" });
  await expect(charge).toBeDisabled();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.keyboard.press("Space");
  await expect(charge).toBeEnabled();
  const infantry = page.getByRole("button", { name: /2\. Line infantry/ });
  const friendly = await coordinate(page, 12, 64 * 2 / 3);
  const ground = await coordinate(page, 45, 22);
  const inspection = page.locator(".battle-command-deck .regiment-inspection");
  await page.mouse.click(ground.x, ground.y, { button: "right" });
  await expect(inspection).toContainText("1 orders");
  await page.keyboard.press("c");
  await expect(charge).toHaveAttribute("aria-pressed", "true");
  await page.mouse.click(friendly.x, friendly.y);
  await expect(infantry).toHaveAttribute("aria-pressed", "true");
  await expect(charge).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0);
  await cavalry.click();
  await expect(inspection).toContainText("1 orders");
  await page.keyboard.press("c");
  await page.getByLabel("Battle speed").focus();
  await page.keyboard.press("Escape");
  await expect(charge).toHaveAttribute("aria-pressed", "false");
  await expect(cavalry).toHaveAttribute("aria-pressed", "true");
  await expect(inspection).toContainText("1 orders");
  await battlefield(page).focus();
  await page.keyboard.press("c");
  await page.mouse.click(ground.x, ground.y);
  await expect(page.getByRole("status")).toHaveText("Choose an enemy formation that is still fighting.");
  const enemy = await coordinate(page, 96, 12.8);
  await page.mouse.click(enemy.x, enemy.y);
  await expect(cavalry).toContainText("Charging");
  await expect(charge).toHaveAttribute("aria-pressed", "false");
  await page.mouse.click(friendly.x, friendly.y);
  await expect(infantry).toHaveAttribute("aria-pressed", "true");
  await cavalry.click();
  await expect(inspection).toContainText("1 orders");
  await expect(page.locator(".battle-command-deck .regiment-inspection")).toContainText(/7[01] energy/);
  await expect(charge).toBeDisabled();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.clock.runFor(850);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(cavalry).toContainText("Charge recovery");
  await page.keyboard.press("r");
  await expect(retreat).toHaveAttribute("aria-pressed", "true");
  const destination = await coordinate(page, 13, 21);
  await page.mouse.click(destination.x, destination.y);
  await expect(cavalry).toContainText("Withdrawing");
  await page.getByRole("button", { name: /2\. Line infantry/ }).click();
  const center = await coordinate(page, 55, 32);
  await page.mouse.click(center.x, center.y, { button: "right" });

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.clock.runFor(57_000);
  const exported = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Replay" }).click();
  const file = await (await exported).path();
  const recording = JSON.parse(await readFile(file, "utf8"));
  expect(recording.version).toBe("field-command-v3");
  expect(recording.frames[0].units.map((unit: { id: number }) => unit.id)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(recording.actions).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: { type: "charge", ids: [0], target: 2 } }),
    expect.objectContaining({ action: expect.objectContaining({ type: "withdraw", ids: [0] }) }),
  ]));
  expect(recording.events).toEqual(expect.arrayContaining([expect.objectContaining({ type: "volley", unit: 1 })]));

  await page.getByRole("button", { name: "Watch Replay" }).click();
  const replayPosition = await coordinate(page, 21, 21);
  await page.mouse.click(replayPosition.x, replayPosition.y);
  await expect(page.locator(".field-dock .regiment-inspection")).toContainText(/energy.*Charging/);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Report" }).click();
  await page.getByRole("button", { name: "Change army" }).click();
  await page.getByText("Replay import", { exact: true }).click();
  await page.getByLabel("Open Replay").setInputFiles(file);
  await expect(page.getByLabel("Replay position")).toBeVisible();
});

for (const mobile of [false, true]) {
  test(`first-time recruitment and briefing on ${mobile ? "mobile" : "desktop"}`, { tag: "@beginner" },
    async ({ browser, baseURL }, testInfo) => {
      test.setTimeout(90_000); // This flow advances a full battle with the browser clock.
      const context = await browser.newContext({ baseURL, viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        hasTouch: mobile, isMobile: mobile });
      const page = await context.newPage();
      await page.clock.install();
      try {
        await page.goto("/field-command.html");
        await reducePaintFrequency(page);
        const action = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
        // Blocked regiment cards are aria-disabled but still explain themselves when pressed.
        const activate = async (name: string | RegExp, force = false) => mobile ? action(name).tap({ force }) : action(name).click({ force });
        const alert = page.locator(".recruit-notice [role=alert]");
        const status = page.locator(".recruit-notice [role=status]");
        const pike = /^(Recruit|Replace with) Pikemen/;
        const siege = /^Recruit Heavy artillery/;
        await expect(page.getByRole("heading", { name: "Quick Battle" })).toBeVisible();
        await expect(page.getByRole("tablist")).toBeHidden();
        await activate("Build a custom army");
        await expect(page.getByRole("heading", { name: "Choose the battlefield" })).toBeVisible();
        await activate("Continue to recruitment");
        await expect(page.getByRole("tab", { name: "Infantry" })).toHaveAttribute("aria-selected", "true");
        const pickCategory = async (name: string) => {
          const tab = page.getByRole("tab", { name });
          if (mobile) await tab.tap(); else await tab.click();
        };
        await activate(pike, true);
        await expect(alert).toContainText(/roster is full.*remove a regiment.*replace/i);
        await activate(/^1\. Line infantry/);
        await expect(page.getByText(/Replacing Line infantry/)).toBeVisible();
        await activate(pike);
        await expect(status).toHaveText("Replaced Line infantry with Pikemen.");
        await activate("Remove formation 1: Pikemen");
        await expect(status).toHaveText("Removed Pikemen.");
        await activate("Clear");
        await pickCategory("Artillery");
        await activate(siege);
        await expect(status).toHaveText("Recruited Heavy artillery.");
        await activate(siege, true);
        await expect(alert).toHaveText("Artillery limit reached (1). Remove or replace an artillery regiment.");
        await activate("Clear");
        await pickCategory("Cavalry");
        await activate(/^Recruit Heavy cavalry/);
        await activate(/^Recruit Heavy cavalry/);
        await pickCategory("Artillery");
        await activate(siege, true);
        await expect(alert).toHaveText("You need 15 more crowns for this regiment.");
        await expect(page.locator(".muster-treasury")).toContainText("150 crowns left");
        await expect(alert).toBeInViewport();
        await alert.scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath("recruitment.jpg"), quality: 85 });

        if (mobile) {
          await page.goto("/field-command.html?quick=1");
          await reducePaintFrequency(page);
        } else await activate("Quick Battle");
        const briefing = page.getByRole("dialog", { name: "Battle briefing" });
        await expect(briefing).toContainText("85 seconds in total");
        await expect(briefing).toContainText("At 175 seconds");
        await page.keyboard.press("Space");
        await page.clock.runFor(600);
        await expect(page.locator(".field-clock")).toHaveText("0:00");
        await page.screenshot({ path: testInfo.outputPath("briefing.jpg"), quality: 85 });
        await activate("Full Field Manual");
        await expect(page.getByRole("dialog", { name: "Field Manual" })).toBeVisible();
        await activate("Close");
        await briefing.getByRole("checkbox", { name: "Don't show again" }).check();
        if (mobile) await activate("Continue to deployment");
        else await action("Continue to deployment").press("Enter");
        await expect(briefing).toBeHidden();
        await expect.poll(() => page.evaluate(() => localStorage.getItem("field-briefing-dismissed"))).toBe("true");
        await expect(page.locator(".field-roster button")).toHaveCount(4);
        const nextTab = await context.newPage();
        await nextTab.goto("/field-command.html?quick=1");
        await expect(nextTab.getByRole("button", { name: "Begin Battle" })).toBeVisible();
        await expect(nextTab.getByRole("dialog", { name: "Battle briefing" })).toBeHidden();
        await nextTab.close();

        await activate("Help");
        await expect(briefing).toBeVisible();
        await briefing.getByRole("checkbox", { name: "Don't show again" }).uncheck();
        await activate("Continue to deployment");
        await expect.poll(() => page.evaluate(() => localStorage.getItem("field-briefing-dismissed"))).toBe(null);
        await expect(page.getByLabel("Objective control", { exact: true })).toContainText("Unclaimed");
        await activate(/1\. Line infantry/);
        const position = await coordinate(page, 21, 12.8);
        if (mobile) {
          await activate("Order");
          await page.touchscreen.tap(position.x, position.y);
        } else await page.mouse.click(position.x, position.y, { button: "right" });
        await expect(page.getByText(/inside the blue zone, clear/)).toHaveCount(0);
        await page.getByLabel("Battle speed").selectOption("4");
        await activate("Begin Battle");
        await page.clock.runFor(900);
        await activate("Help");
        const time = await page.locator(".field-clock").textContent();
        await page.clock.runFor(3000);
        await expect(page.locator(".field-clock")).toHaveText(time!);
        await activate("Return to battlefield");
        await expect(page.getByText("Paused", { exact: true })).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath("battlefield.jpg"), quality: 85 });
        await activate("Play");
        await page.clock.runFor(57_000);
        await expect(page.getByText(/After-action report/)).toBeVisible();
        await page.evaluate(() => {
          localStorage.removeItem("field-briefing-dismissed");
        });
        await activate("Watch Replay");
        await expect(page.getByLabel("Replay position")).toBeVisible();
        await expect(briefing).toBeHidden();
        await activate("Menu");
        await activate("Report");
        await activate("Rematch");
        await expect(briefing).toBeVisible();
        await activate("Continue to deployment");
        const newBattle = await context.newPage();
        await newBattle.addInitScript(() => sessionStorage.setItem("field-briefing-seen", "true"));
        await newBattle.goto("/field-command.html?quick=1");
        await expect(newBattle.getByRole("dialog", { name: "Battle briefing" })).toBeVisible();
        await newBattle.close();
      } finally { await context.close(); }
    });
}
