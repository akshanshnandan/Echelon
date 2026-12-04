import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { scoreSamples } from "../src/gameplay/score.ts";

const root = process.argv[2] ?? "runs/field-arena/phase35b";
const headed = process.argv.includes("--headed");
const footage = process.argv.includes("--footage");
const quick = process.argv.includes("--quick");
await mkdir(root,{recursive:true});
const browser=await chromium.launch({headless:!headed,args:["--enable-unsafe-swiftshader"]});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("http://127.0.0.1:5184/experimental/battlefield/");
  await page.waitForFunction(()=>window.previewBattlefield);
  const preview=state=>page.evaluate(input=>window.previewBattlefield(input),state);
  const fixture={tick:171.4,zoom:1.45,pitch:.66,cinema:true,x:87,y:64};
  const shot=async(name,state)=>{
    await preview(state);
    await page.locator(".theater").screenshot({path:join(root,name+".png")});
  };
  await shot("original",{...fixture,renderer:"original"});
  await shot("sprites-engagement",fixture);
  await shot("webgl-engagement",{...fixture,renderer:"webgl"});
  if(await page.locator("#renderer").inputValue()!=="webgl")throw Error("WebGL2 prototype could not start");
  await shot("infantry-close",{tick:42,scene:"square",zoom:4.8,x:50,y:32});
  await shot("terrain",{...fixture,tick:233,zoom:1.02,x:86,y:60});
  await shot("synthetic-25v25",{scene:"large",zoom:1.1,tick:171,cinema:true});
  const results=[];
  async function measure(states){
    if(quick)return;
    for(const state of states){
      const sample=await page.evaluate(input=>window.measureBattlefield(input),state);
      const cdp=await page.context().newCDPSession(page);
      const {usedSize}=await cdp.send("Runtime.getHeapUsage");
      await cdp.detach();
      results.push({...state,...sample,heapMiB:usedSize/2**20});
    }
  }
  const settings=["sprites","webgl"].flatMap(renderer=>[
    {renderer,zoom:1,fidelity:"high",effects:true},{renderer,zoom:2.45,fidelity:"low",effects:false},
  ]);
  await measure(settings.map(state=>({...state,size:15,tick:174,scene:"battle",x:87,y:64})));
  await measure(settings.map(state=>({...state,size:25,tick:174,scene:"large",x:87,y:64})));
  await page.locator("#size").selectOption("4");
  await page.locator("#run").click();
  await page.waitForFunction(()=>document.querySelector("#status").textContent.startsWith("Verified precomputed replay"));
  const download=page.waitForEvent("download");
  await page.locator("summary").first().click();
  await page.locator("#export").click();
  const recording=await download;
  const path=join(root,"verified-match.json");
  await recording.saveAs(path);
  const match=JSON.parse(await readFile(path,"utf8"));
  const reproduction=page.waitForResponse(response=>response.url().endsWith("/arena-local/verify"));
  await page.locator("#import").setInputFiles(path);
  const replayResponse=await reproduction;
  if(!replayResponse.ok()||(await replayResponse.json()).recording.digest!==match.digest)
    throw Error("The browser could not reproduce the downloaded match");
  await page.waitForFunction(digest=>document.querySelector("#status").textContent.includes(digest),match.digest.slice(0,12));
  const actual=match.events.find(e=>["volley","cannon","charge"].includes(e.type));
  await measure(settings.map(state=>({...state,size:4,tick:actual?.tick??140,scene:"battle",x:actual?.point?.x,y:actual?.point?.y})));
  await preview({tick:(actual?.tick??140)+20,zoom:1.4,x:actual?.point?.x,y:actual?.point?.y});
  await page.locator(".analytics").screenshot({path:join(root,"decision-analysis.png")});
  const board=page.locator("#tournament");
  await board.locator("table").first().waitFor();
  await board.screenshot({path:join(root,"tournament.png")});
  await page.locator("#group").selectOption("native-reference-v1");
  if(!(await board.innerText()).includes("Native scripted commander"))throw Error("Native standings not displayed");
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:join(root,"mobile.png"),fullPage:true});
  await page.setViewportSize({width:1440,height:900});
  if(footage){
    await mkdir(join(root,"frames"),{recursive:true});
    await page.locator("#history").selectOption("fixture");
    await page.addStyleTag({content:".theater{width:1280px;height:720px} #cinematic{display:none}"});
    await page.evaluate(()=>{
      const tag=document.createElement("div");
      tag.id="clip-title";
      Object.assign(tag.style,{position:"absolute",bottom:"32px",left:"36px",color:"#f5dfb4",font:"bold 26px Georgia",textShadow:"0 2px 5px black"});
      document.querySelector(".theater").append(tag);
    });
    for(let i=0;i<108;i++){
      const tick=152+i*1.64;
      const framing=i<34?{x:86+i*.07,y:64,zoom:2.9}:i<76?{x:92-(i-34)*.15,y:63,zoom:1.7}:{x:85,y:59,zoom:1.2};
      const cut=i===0||i===34||i===76||i===96;
      if(cut)await page.locator("#clip-title").evaluate((tag,title)=>{tag.textContent=title;},
        i===0?"Experimental battlefield · Field Command v3":i===34?"Verified AI vs AI match":i===96?"ECHELON · playechelon.org":"");
      await preview({tick,pitch:.66,cinema:true,...framing});
      await page.locator(".theater").screenshot({path:join(root,"frames",String(i+1).padStart(4,"0")+".png")});
    }
    const score=scoreSamples(44100,18);
    const pcm=Buffer.alloc(score.length*2);
    for (let index=0;index<score.length;index++) pcm.writeInt16LE(Math.round(Math.max(-1,Math.min(1,score[index]))*32767),index*2);
    await writeFile(join(root,"score.pcm"),pcm);
  }
  const agent=await page.evaluate(()=>navigator.userAgent);
  await writeFile(join(root,"render-performance.json"),JSON.stringify({headed,agent,results},null,2));
  if(errors.length)throw Error(errors.join("\n"));
  console.log("Arena browser verification passed. Match "+match.digest);
}finally{await browser.close();}
