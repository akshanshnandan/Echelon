import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const root=resolve(import.meta.dirname,"../..");
const material=process.argv.includes("--material");
const candidates=process.argv.includes("--candidates");
const v2=material||candidates||process.argv.includes("--v2");
const source=resolve(root,material?"docs/phase38c/material-replay.json":candidates?"docs/phase38c/showcase.json":v2?"docs/phase38a/showcase.json":"docs/experimental-battlefield/captures/arena-cinematic-source.json");
const work=resolve(root,material?"runs/phase40b/material-capture":candidates?"runs/arena-candidates/capture":v2?"runs/arena-v2/capture":"runs/field-arena/phase35a-gameplay");
const output=resolve(root,material?"docs/phase40b/promo":candidates?"docs/phase38c":v2?"docs/phase38a":"docs/experimental-battlefield/captures/phase35a");
const fps=30;
// Optional --clip=name:firstTick:lastTick:x:y:zoom captures a custom window of the same verified replay.
const custom=process.argv.find(arg=>arg.startsWith("--clip="))?.slice(7).split(":");
const framesOnly=process.argv.includes("--frames-only");
const clips=custom?[{name:custom[0],first:+custom[1],last:+custom[2],x:+custom[3],y:+custom[4],zoom:+custom[5]}]:material?[{name:"material-gameplay",first:120,last:220,x:54,y:32,zoom:2.55}]:candidates?[{name:"candidate-gameplay",first:120,last:220,x:54,y:32,zoom:2.55}]:v2?[{name:"arena-v2-gameplay",first:132,last:222,x:80,y:61,zoom:2.05}]:[
  {name:"march-and-stop",first:176,last:196,x:70,y:49,zoom:3.4},
  {name:"formation-turn",first:186,last:204,x:69,y:49,zoom:4.5},
  {name:"engagement",first:200,last:222,x:84,y:55,zoom:2.6},
  {name:"fallen-and-smoke",first:240,last:265,x:85,y:55,zoom:2.6},
  {name:"full-battle",first:200,last:250,x:82,y:54,zoom:1.7},
];
await mkdir(work,{recursive:true});await mkdir(output,{recursive:true});
const framesPath=resolve(work,"verified-frames.json");
const verified=execFileSync(process.execPath,material||candidates?["web/field-arena/learning-worker.mjs","--verify",source]:v2?["web/field-arena/run-v2.mjs","--verify",source,framesPath]:
  ["web/field-arena/run.mjs","--verify",source,"--frames",framesPath],{cwd:root,stdio:"pipe"});
const recording=JSON.parse(await readFile(source,"utf8"));
const reproduced=material||candidates?null:JSON.parse(await readFile(framesPath,"utf8"));
if(material||candidates?recording.digest!==verified.toString().trim():v2?recording.battle.digest!==reproduced.recording.battle.digest:recording.digest!==reproduced.digest)
  throw new Error("Gameplay source verification failed");
const port=material?"4395":candidates?"4394":v2?"4393":"5184";
const url=`http://127.0.0.1:${port}/experimental/battlefield/`;
const server=spawn(process.execPath,["web/experimental/battlefield/serve.mjs"],
  {cwd:root,env:{...process.env,ECHELON_ARENA_PORT:port},stdio:"ignore"});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    if(server.exitCode!==null)throw Error("Arena preview exited during startup");
    try{ready=(await fetch(url)).ok;}catch{/* wait */}
    if(ready)break;
    await new Promise(resolveWait=>setTimeout(resolveWait,250));
  }
  if(!ready)throw new Error("Arena preview did not start");
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto(url+(v2?"?arena=v2":""));
  await page.waitForFunction(()=>!!window.loadCinematicRecording);
  if(material||candidates){
    if(material)await page.locator("#import").setInputFiles(source);
    else await page.getByRole("button",{name:"Watch trained candidate policy"}).click();
    await page.getByText(recording.digest.slice(0,12),{exact:false}).waitFor();
    await page.getByRole("slider",{name:"Battle time"}).fill("170");
    await page.getByText("Verified Field V5 command stream",{exact:true}).waitFor();
    await page.setViewportSize({width:1920,height:1080});
    console.log("Verified trained candidate replay import, commands and scrubbing");
  }else if(v2&&custom){
    // Custom windows only replay the committed, digest-verified showcase.
    const showcase=page.waitForResponse(response=>response.url().endsWith("/arena-local/verify"));
    await page.getByRole("button",{name:"Watch verified showcase"}).click();
    if(!(await showcase).ok())throw Error("V2 showcase playback failed");
    await page.getByText(recording.battle.digest.slice(0,12),{exact:false}).waitFor();
    await page.setViewportSize({width:1920,height:1080});
    console.log("Verified V2 showcase playback");
  }else if(v2){
    await page.getByRole("heading",{name:"The V2 Arena"}).waitFor();
    await page.getByRole("cell",{name:"Aggressive",exact:true}).first().waitFor();
    await page.getByRole("cell",{name:"Trained reinforcement learning",exact:true}).waitFor();
    await page.getByRole("cell",{name:"Experimental random reference",exact:true}).waitFor();
    await page.getByLabel("Formations per side").selectOption("4");
    await page.getByRole("button",{name:"Generate match"}).click();
    await page.getByText(/Verified precomputed replay/).waitFor();
    await page.locator("summary").first().click();
    const downloaded=page.waitForEvent("download");
    await page.getByRole("button",{name:"Export verified recording"}).click();
    const replayPath=resolve(work,"browser-replay.json");
    await (await downloaded).saveAs(replayPath);
    const checked=page.waitForResponse(response=>response.url().endsWith("/arena-local/verify"));
    await page.locator("#import").setInputFiles(replayPath);
    if(!(await checked).ok())throw Error("V2 Arena import failed");
    const showcase=page.waitForResponse(response=>response.url().endsWith("/arena-local/verify"));
    await page.getByRole("button",{name:"Watch verified showcase"}).click();
    if(!(await showcase).ok())throw Error("V2 showcase playback failed");
    await page.getByText(recording.battle.digest.slice(0,12),{exact:false}).waitFor();
    await page.getByRole("slider",{name:"Battle time"}).fill("170");
    if(!(await page.locator("#decisions").innerText()).includes("Aggressive"))
      throw Error("V2 command panel did not render");
    console.log("Verified V2 Arena generation, leaderboard, import, export and scrubbing");
    await page.setViewportSize({width:1920,height:1080});
  }
  const width=v2?1920:1280,height=v2?1080:720;
  await page.addStyleTag({content:`.theater{position:fixed!important;inset:0!important;width:${width}px!important;
    height:${height}px!important;max-width:none!important;aspect-ratio:auto!important;border:0!important}
    .theater canvas{width:${width}px!important;height:${height}px!important}`});
  if(!v2)await page.evaluate(payload=>window.loadCinematicRecording(payload.recording,payload.frames),
    {recording,frames:reproduced.frames});
  const only=process.argv.find(arg=>arg.startsWith("--only="))?.slice(7)?.split(",");
  for(const clip of clips.filter(clip=>!process.argv.includes("--check")&&(!only||only.includes(clip.name)))){
    const directory=resolve(work,clip.name);await mkdir(directory,{recursive:true});
    const count=Math.round((clip.last-clip.first)/5*fps);
    for(let index=0;index<count;index++){
      const tick=clip.first+index*5/fps;
      const data=await page.evaluate(({tick,clip})=>{
        window.previewBattlefield({tick,x:clip.x,y:clip.y,zoom:clip.zoom,pitch:.66,
          renderer:"sprites",fidelity:"high",effects:true,lockedCamera:true});
        return document.querySelector("#sprites").toDataURL("image/jpeg",.92).split(",")[1];
      },{tick,clip});
      await writeFile(resolve(directory,`${String(index).padStart(4,"0")}.jpg`),Buffer.from(data,"base64"));
    }
    if(framesOnly){process.stdout.write(`${clip.name}: ${count} original frames in ${directory}\n`);continue;}
    const destination=resolve(output,`${clip.name}.mp4`);
    execFileSync(process.env.FFMPEG_EXE??"ffmpeg",["-y","-hide_banner","-loglevel","error","-framerate",String(fps),
      "-i",resolve(directory,"%04d.jpg"),"-c:v","libx264","-preset",v2?"veryfast":"medium","-crf","19",
      "-vf","scale=in_range=full:out_range=tv,format=yuv420p","-color_range","tv","-colorspace","bt709",
      "-color_primaries","bt709","-color_trc","bt709","-movflags","+faststart",destination],{cwd:root,stdio:"inherit"});
    process.stdout.write(`${clip.name}: ${count} original frames, ${count/fps}s, ${destination}\n`);
  }
  if(errors.length)throw new Error(errors.join("\n"));
}finally{await browser?.close();server.kill();}
