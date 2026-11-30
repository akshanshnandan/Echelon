/** Capture authentic Command gameplay and verified replays in the local browser. */
import { chromium } from '@playwright/test';
import { mkdir, unlink } from 'node:fs/promises';

const base = process.env.ECHELON_BASE_URL ?? 'http://127.0.0.1:8000';
const output = '../docs';
await mkdir(output, {recursive:true});
const browser = await chromium.launch({headless:true});

async function capture(name, actions) {
  const context = await browser.newContext({viewport:{width:1280,height:800},
    recordVideo:{dir:output,size:{width:1280,height:800}}});
  const page = await context.newPage();
  try {
    await page.goto(base);
    await actions(page);
    const video=page.video();
    await context.close();
    if (!video) throw new Error('Playwright video capture unavailable');
    await video.saveAs(`${output}/${name}`);
    await unlink(await video.path());
    console.log(`Captured ${output}/${name}`);
  } catch(error) {await context.close();throw error;}
}

await capture('phase18_grand_command.webm',async(page)=>{
  await page.getByRole('button',{name:'Play Echelon'}).click();
  await page.getByLabel('Battle size').selectOption('grand');
  const created=page.waitForResponse((response)=>response.url().endsWith('/api/command')&&response.request().method()==='POST');
  await page.getByRole('button',{name:/Begin battle/}).click();
  const id=(await (await created).json()).id;
  await page.locator("svg[aria-label='Command battlefield'] [data-unit-id]").first().waitFor();
  await page.getByRole('button',{name:'Got it'}).click();
  if (await page.locator("svg[aria-label='Command battlefield'] [data-unit-id]").count()!==30)
    throw new Error('Grand Command did not deploy 30 formations');
  const order=await page.request.post(`${base}/api/command/${id}/orders`,
    {data:{ids:['B1','B2','B3','B4'],kind:'ATTACK',target:'R1'}});
  if (!order.ok()) throw new Error(`Grand Command order failed: ${order.status()}`);
  await page.getByLabel('Simulation speed').selectOption('4');
  await page.waitForTimeout(8500);
});

await capture('phase18_ai_duel.webm',async(page)=>{
  await page.getByRole('button',{name:'AI Laboratory'}).click();
  await page.getByRole('heading',{name:'Recorded AI battles'}).waitFor();
  await page.getByLabel('Archived AI battle').selectOption('/research/balanced_vs_cem.json');
  await page.getByText(/command-general-balanced \(Blue\) vs command-cem-seed0-gen5/).waitFor();
  await page.getByLabel('Command replay speed').selectOption('2');
  await page.getByRole('button',{name:'Play Command replay'}).click();
  await page.waitForTimeout(8500);
});

await capture('phase18_routing_morale.webm',async(page)=>{
  await page.getByRole('button',{name:'AI Laboratory'}).click();
  await page.getByRole('heading',{name:'Recorded AI battles'}).waitFor();
  await page.getByLabel('Archived AI battle').selectOption('/research/balanced_vs_cem.json');
  await page.getByText(/command-general-balanced \(Blue\) vs command-cem-seed0-gen5/).waitFor();
  const slider=page.getByLabel('Command replay timeline');
  const box=await slider.boundingBox();
  if (!box) throw new Error('Replay timeline is unavailable');
  await slider.click({position:{x:box.width*0.415,y:box.height/2}});
  await page.evaluate(()=>window.scrollTo(0,180));
  await page.getByLabel('Command replay speed').selectOption('1');
  await page.getByRole('button',{name:'Play Command replay'}).click();
  await page.getByText(/routed/).first().waitFor({timeout:8000});
  await page.waitForTimeout(6000);
});

await browser.close();
