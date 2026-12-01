import { chromium } from "@playwright/test";

const origin = process.env.FIELD_BASE_URL ?? "http://127.0.0.1:4192";
const browser = await chromium.launch();
try {
  for (const size of [4, 15]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(new URL("/field-command.html", origin).href);
    await page.getByLabel("Battle size").selectOption(String(size));
    await page.getByRole("button", { name: "Quick Battle" }).click();
    const canvas = page.getByLabel("Crossroads battlefield");
    await canvas.waitFor();
    await page.evaluate(() => {
      const metrics = { intervals: [], paints: 0, longTasks: 0, active: false };
      window.fieldProfile = metrics;
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        metrics.paints++;
        return draw.apply(this, args);
      };
      new PerformanceObserver(list => {
        if (metrics.active) metrics.longTasks += list.getEntries().length;
      }).observe({ type: "longtask" });
      let previous;
      function frame(now) {
        if (metrics.active && previous !== undefined) metrics.intervals.push(now - previous);
        previous = now;
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    await page.waitForTimeout(1000);
    const idlePaints = await page.evaluate(() => window.fieldProfile.paints);
    await page.getByRole("button", { name: "Select all" }).click();
    await page.getByLabel("Battle speed").selectOption("4");
    await page.evaluate(() => { window.fieldProfile.active = true; });
    await page.getByRole("button", { name: "Begin Battle" }).click();
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
    await page.getByText(/After-action report/).waitFor({ timeout: 180_000 });
    const { intervals, longTasks } = await page.evaluate(() => {
      window.fieldProfile.active = false;
      return window.fieldProfile;
    });
    const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    const p95 = intervals.sort((a, b) => a - b)[Math.floor(intervals.length * .95)];
    console.log(JSON.stringify({ size, idlePaints, fps: +(1000 / mean).toFixed(1), p95Ms: +p95.toFixed(1),
      longTasks, frames: intervals.length, result: await page.getByRole("heading", { level: 1 }).textContent() }));
    await page.close();
  }
} finally {
  await browser.close();
}
