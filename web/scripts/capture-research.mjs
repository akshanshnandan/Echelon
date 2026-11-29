/** Authentic browser capture of versioned Echelon research artifacts. */
import { chromium } from '@playwright/test';
import { mkdir, unlink } from 'node:fs/promises';

const base = process.env.ECHELON_BASE_URL ?? 'http://127.0.0.1:8000';
const output = '../docs';
await mkdir(output, {recursive:true});
const browser = await chromium.launch({headless:true});

async function record(name, actions) {
  const context = await browser.newContext({
    viewport:{width:1280,height:800},
    recordVideo:{dir:output,size:{width:1280,height:800}},
  });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByRole('button',{name:'AI Laboratory'}).click();
  await page.getByRole('heading',{name:'Recorded AI battles'}).waitFor();
  await actions(page);
  const video = page.video();
  await context.close();
  if (!video) throw new Error('Playwright video capture unavailable');
  await video.saveAs(`${output}/${name}`);
  await unlink(await video.path());
  console.log(`Captured ${output}/${name}`);
}

await record('phase18_ai_arena.webm', async (page) => {
  await page.getByLabel('Archived AI battle').selectOption('/research/ppo_a0_vs_balanced.json');
  await page.getByText(/command-ppo-a-seed0-8k \(Blue\)/).waitFor();
  await page.getByLabel('Command replay speed').selectOption('4');
  await page.getByRole('button',{name:'Play Command replay'}).click();
  await page.waitForTimeout(9000);
});

await record('phase18_research_lab.webm', async (page) => {
  for (const tab of ['Leaderboard','Experiments','Model registry','Arena']) {
    await page.getByRole('button',{name:tab,exact:true}).click();
    await page.waitForTimeout(1600);
  }
});

await browser.close();
