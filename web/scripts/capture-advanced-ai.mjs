/** Record genuine local ONNX Arena play and versioned final-test Laboratory views. */
import { chromium } from '@playwright/test';
import { mkdir, unlink } from 'node:fs/promises';

const base = process.env.ECHELON_BASE_URL ?? 'http://127.0.0.1:8000';
const output = '../docs';
await mkdir(output, {recursive:true});
const browser = await chromium.launch({headless:true});

async function capture(name, actions) {
  const context = await browser.newContext({
    viewport:{width:1280,height:800},
    recordVideo:{dir:output,size:{width:1280,height:800}},
  });
  const page = await context.newPage();
  const video = page.video();
  let complete = false;
  try {
    await page.goto(base);
    await page.getByRole('button',{name:'AI Laboratory'}).click();
    await actions(page);
    complete = true;
  } finally {
    await context.close();
    if (!complete && video) await unlink(await video.path());
  }
  if (!video) throw new Error('Playwright video capture unavailable');
  await video.saveAs(`${output}/${name}`);
  await unlink(await video.path());
  console.log(`Captured ${output}/${name}`);
}

try {
  if (!process.argv.includes('--only-laboratory')) {
    const config = await fetch(`${base}/api/config`);
    if (!config.ok) throw new Error(`Local API config failed: ${config.status}`);
    const agents = (await config.json()).arena_agents ?? [];
    if (!['ppo_fixed_seed1_50k','ppo_mixed_seed1_50k'].every((name)=>agents.includes(name))) {
      throw new Error('Enable the trusted local ONNX actors before capturing trained play');
    }
    await capture('phase21_trained_live_arena.webm', async (page) => {
    await page.getByRole('heading',{name:'Live AI Arena'}).waitFor();
    await page.getByLabel('Blue Arena general').selectOption('ppo_fixed_seed1_50k');
    await page.getByLabel('Red Arena general').selectOption('ppo_mixed_seed1_50k');
    await page.getByLabel('Arena map').selectOption('ridge_forest');
    await page.getByLabel('Arena seed').fill('23');
    await page.getByRole('button',{name:'Start live battle'}).click();
    await page.getByLabel('Live Arena speed').selectOption('4');
    await page.locator('svg[aria-label="Command battlefield"]').scrollIntoViewIfNeeded();
    await page.getByRole('button',{name:'Download verified recording'}).waitFor({timeout:30000});
    await page.waitForTimeout(1600);
    });
  }

  if (!process.argv.includes('--only-arena')) await capture('phase21_final_laboratory.webm', async (page) => {
    await page.getByRole('button',{name:'Leaderboard'}).click();
    await page.getByRole('heading',{name:'Frozen 4v4 comparison'}).waitFor();
    await page.waitForTimeout(1700);
    await page.getByLabel('Leaderboard map').selectOption('ridge_forest');
    await page.waitForTimeout(1400);
    await page.getByRole('button',{name:'Experiments'}).click();
    await page.getByRole('heading',{name:'Longer PPO training'}).waitFor();
    await page.waitForTimeout(1600);
    await page.getByRole('button',{name:'Model registry'}).click();
    await page.getByRole('button',{name:/Command PPO fixed seed 1 .*50K/}).click();
    await page.getByRole('heading',{name:'Reserved final test'}).waitFor();
    await page.waitForTimeout(1700);
  });
} finally {
  await browser.close();
}
