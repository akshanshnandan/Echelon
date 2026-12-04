import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const root=resolve(import.meta.dirname,"../..");
const source=resolve(root,"docs/experimental-battlefield/captures/arena-cinematic-source.json");
const work=resolve(root,"runs/field-arena/phase35a-gameplay");
const output=resolve(root,"docs/experimental-battlefield/captures/phase35a");
const fps=30;
const clips=[
  {name:"march-and-stop",first:176,last:196,x:70,y:49,zoom:3.4},
  {name:"formation-turn",first:186,last:204,x:69,y:49,zoom:4.5},
  {name:"engagement",first:200,last:222,x:84,y:55,zoom:2.6},
  {name:"fallen-and-smoke",first:240,last:265,x:85,y:55,zoom:2.6},
  {name:"full-battle",first:200,last:250,x:82,y:54,zoom:1.7},
];
await mkdir(work,{recursive:true});await mkdir(output,{recursive:true});
const framesPath=resolve(work,"verified-frames.json");
execFileSync(process.execPath,["web/field-arena/run.mjs","--verify",source,"--frames",framesPath],{cwd:root,stdio:"pipe"});
const recording=JSON.parse(await readFile(source,"utf8"));
const reproduced=JSON.parse(await readFile(framesPath,"utf8"));
if(recording.digest!==reproduced.digest)throw new Error("Gameplay source verification failed");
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
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto("http://127.0.0.1:5184/experimental/battlefield/");
  await page.waitForFunction(()=>!!window.loadCinematicRecording);
  await page.addStyleTag({content:`.theater{position:fixed!important;inset:0!important;width:1280px!important;
    height:720px!important;max-width:none!important;aspect-ratio:auto!important;border:0!important}
    .theater canvas{width:1280px!important;height:720px!important}`});
  await page.evaluate(payload=>window.loadCinematicRecording(payload.recording,payload.frames),
    {recording,frames:reproduced.frames});
  const only=process.argv.find(arg=>arg.startsWith("--only="))?.slice(7)?.split(",");
  for(const clip of clips.filter(clip=>!only||only.includes(clip.name))){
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
    const destination=resolve(output,`${clip.name}.mp4`);
    execFileSync(process.env.FFMPEG_EXE??"ffmpeg",["-y","-hide_banner","-loglevel","error","-framerate",String(fps),
      "-i",resolve(directory,"%04d.jpg"),"-c:v","libx264","-preset","medium","-crf","19",
      "-vf","scale=in_range=full:out_range=tv,format=yuv420p","-color_range","tv","-colorspace","bt709",
      "-color_primaries","bt709","-color_trc","bt709","-movflags","+faststart",destination],{cwd:root,stdio:"inherit"});
    process.stdout.write(`${clip.name}: ${count} original frames, ${count/fps}s, ${destination}\n`);
  }
  if(errors.length)throw new Error(errors.join("\n"));
}finally{await browser?.close();server.kill();}
