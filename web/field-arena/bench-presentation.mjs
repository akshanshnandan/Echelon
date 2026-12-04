import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const root=resolve(import.meta.dirname,"../..");
const recording=JSON.parse(await readFile(resolve(root,"docs/experimental-battlefield/captures/arena-cinematic-source.json")));
const verified=JSON.parse(await readFile(resolve(root,"runs/field-arena/phase35a-gameplay/verified-frames.json")));
if(recording.digest!==verified.digest)throw new Error("Verify the recording before benchmarking");
const server=spawn(process.execPath,["web/experimental/battlefield/serve.mjs"],{cwd:root,stdio:"ignore"});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{ready=(await fetch("http://127.0.0.1:5184/experimental/battlefield/")).ok;}catch{/* wait */}
    if(ready)break;
    await new Promise(resolveWait=>setTimeout(resolveWait,250));
  }
  if(!ready)throw new Error("Arena preview did not start");
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  await page.goto("http://127.0.0.1:5184/experimental/battlefield/");
  await page.waitForFunction(()=>!!window.loadCinematicRecording);
  await page.evaluate(payload=>window.loadCinematicRecording(payload.recording,payload.frames),
    {recording,frames:verified.frames});
  for(const zoom of [1.7,2.6]){
    const measured=await page.evaluate(state=>window.measureBattlefield(state),{
      tick:250,zoom,pitch:.66,x:85,y:55,renderer:"sprites",fidelity:"high",effects:true,lockedCamera:true});
    process.stdout.write(JSON.stringify({match:"15v15",tick:250,zoom,...measured})+"\n");
  }
}finally{await browser?.close();server.kill();}
