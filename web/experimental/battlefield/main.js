import fixture from "./sample.json";
import {clamp,labels,makeActors,resolveMap,sample,study} from "./scene.js";
import {spriteRenderer,webglRenderer} from "./render.js";
import {paint} from "../../src/gameplay/map";
import {stepSeconds} from "../../src/gameplay/field";
import {learnedArenaGenerals,learnedArenaRequest} from "../../src/live-ai/arena-menu";

const el=id=>document.getElementById(id);
const option=(value,label)=>new Option(label,value);
const assign=(id,text)=>{el(id).textContent=text;};
const v2=new URLSearchParams(location.search).get("arena")==="v2";
const hosted=import.meta.env.VITE_UNIFIED_PREVIEW==="1";
const tacticalNames={balanced:"Balanced",aggressive:"Aggressive",defensive:"Defensive",maneuver:"Maneuver"};
const names={tactical:"Tactical utility",strategist:"Objective strategy",formation:"Formation coordination",
  planner:"Bounded lookahead",hybrid:"Hybrid planning",scripted:"Native scripted commander",utility:"Legacy utility",random:"Legacy random",objective:"Legacy objective"};
for(const id of ["blue","red"]){
  const list=Object.entries(names).slice(0,id==="blue"?6:5);
  el(id).replaceChildren(...list.map(([key,label])=>option(key,label)));
}
el("blue").value="formation";el("red").value="hybrid";
if(v2){
  if(hosted){
    el("arena-version").remove();
    [...el("size").options].find(option=>option.value==="15").disabled=true;
    el("size").value="4";
    el("seed").value="1000";
  }
  for(const id of ["blue","red"])el(id).replaceChildren(...Object.entries(tacticalNames).map(([key,name])=>option(key,name)));
  el("red").value="maneuver";
  addLearnedGenerals();
  el("map").append(option("countryside","Generated countryside · three points"));
  if(!hosted){el("arena-version").href="?arena=v3";assign("arena-version","Open V3 Arena");}
  assign("arena-heading",hosted?"FIELD COMMAND V2 · ONLINE PREVIEW":"FIELD COMMAND V2 · LOCAL COMPETITION");
  document.querySelector("main h1").textContent="The V2 Arena";
  document.querySelector(".intro p").textContent="Choose two handcrafted generals, then watch the recorded tactical battle.";
  const showcase=document.createElement("button");
  showcase.type="button";showcase.className="parchment-button";showcase.textContent="Watch verified showcase";
  showcase.onclick=async()=>{
    try{
      const response=await fetch("/arena-local/v2/showcase");
      if(!response.ok)throw Error("Showcase is unavailable");
      await request("verify",await response.json());
    }catch(error){assign("status",error.message);}
  };
  el("match-form").append(showcase);
  const candidates=document.createElement("button");
  candidates.type="button";candidates.className="parchment-button";candidates.textContent="Watch trained general (recorded)";
  candidates.onclick=async()=>{
    try{
      const response=await fetch("/arena-local/v2/candidate-showcase");
      if(!response.ok)throw Error("Candidate showcase is unavailable");
      await request("verify",await response.json());
    }catch(error){assign("status",error.message);}
  };
  el("match-form").append(candidates);
  loadLearningResults();
  if(hosted)loadOnlineHistory();
}
async function loadOnlineHistory(){
  let panel=document.getElementById("online-history");
  if(!panel){panel=document.createElement("section");panel.id="online-history";panel.className="panel";
    el("tournament").after(panel);}
  try{
    const response=await fetch("/arena-local/v2/history");
    if(!response.ok)throw Error();
    const matches=await response.json();
    const title=document.createElement("h2");title.textContent="Recent online matches";
    const note=document.createElement("p");note.textContent="Current server session · generated with built-in generals · recordings can be exported after playback.";
    panel.replaceChildren(title,note,...(matches.length?[table(["Seed","Map","Size","Blue","Red","Winner","Digest"],matches.map(match=>
      [match.seed,match.map,match.size,tacticalNames[match.blue],tacticalNames[match.red],match.winner??"draw",match.digest.slice(0,12)]))]:[document.createTextNode("No online matches yet.")]));
  }catch{panel.textContent="Recent match history is temporarily unavailable.";}
}
const history=new Map();
const mode=()=>el("renderer").value;
const theater=document.querySelector(".theater");
const renderers={sprites:spriteRenderer(el("sprites"))};
let record,map,tick,selected,paused=matchMedia("(prefers-reduced-motion: reduce)").matches,zoom=1,chase,drag,last=0,hold=false;
let camera={x:0,y:0},dest={x:0,y:0};
function selectRecord(value,id){
  record=value;
  map=resolveMap(record.setup);
  tick=record.frames[0].tick;
  selected=record.frames[0].units[0].id;
  camera=dest={x:map.width/2,y:map.height/2};zoom=1;
  el("study").value="battle";el("history").value=id;
  el("scrub").min=tick;el("scrub").max=record.frames.at(-1).tick;
  el("units").replaceChildren(...record.frames[0].units.map(u=>option(u.id,u.side+" · "+labels[u.kind]+" "+(u.id+1))));
  el("units").value=selected;
  el("export").disabled=!record.recording;
  assign("status",record.recording?"Verified battle replay · "+record.digest.slice(0,12):v2?"Choose generals and generate a match, or watch a verified showcase.":"Archived V3 excerpt · generate a match to start");
  const ending=record.final?.result;
  assign("result",ending? (ending.winner ? ending.winner.toUpperCase()+" wins" : "Draw")+" · "+ending.reason : "Recorded battle excerpt");
  drawGraph();
}
function processPayload(payload){
  const {recording,frames}=payload;
  const competition=recording.version==="arena-v2-match-v1";
  const battle=competition?recording.battle:recording;
  const id=battle.digest;
  const tactical=recording.version==="arena-tactical-replay-v1";
  const online=recording.version==="field-v5-online-v1";
  const entry={recording,frames,digest:id,final:battle.final,setup:competition||tactical||online?battle.setup:recording.scenario.setup,
    events:competition||online?payload.events:recording.events,metrics:payload.metrics};
  if(!history.has(id)){
    while(history.size>=6){
      const oldest=history.keys().next().value;history.delete(oldest);
      [...el("history").options].find(o=>o.value===oldest)?.remove();
    }
    history.set(id,entry);
    el("history").append(option(id,competition?tacticalNames[recording.scenario.blue]+" vs "+tacticalNames[recording.scenario.red]+" · V2":
      online?"Verified Field V5 replay":
      tactical?"Experimental v5 · "+entry.setup.size+"v"+entry.setup.size:
      recording.entrants.map(a=>names[a.id]??a.id).join(" vs ")+" · "+recording.scenario.seed));
  }
  selectRecord(history.get(id),id);
}
async function request(endpoint,input){
  el("run").disabled=true;
  assign("status",endpoint.endsWith("match")?"Generating the full match headlessly…":"Reproducing and verifying the recording…");
  try{
    const response=await fetch("/arena-local/"+endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error);
    processPayload(result);
    if(hosted&&endpoint.endsWith("match"))void loadOnlineHistory();
  }catch(error){assign("status",error.message);}
  finally{el("run").disabled=false;}
}
el("match-form").addEventListener("submit",event=>{
  event.preventDefault();
  const choice={blue:el("blue").value,red:el("red").value,map:el("map").value,size:Number(el("size").value),seed:Number(el("seed").value)};
  const learned=v2?learnedArenaRequest(choice):null;
  if(learned){void learnedMatch(learned);return;}
  request(v2?"v2/match":"match",choice);
});
// Learned generals (Workstream C): registry policies are listed beside the handcrafted generals. Their match runs
// in this browser (onnxruntime-web, loaded only now) and the server verifies the model-free recording.
function addLearnedGenerals(){
  const learned=learnedArenaGenerals();
  for(const id of ["blue","red"])for(const general of learned){
    const item=option(general.value,general.label+" · preview");item.dataset.learned="true";el(id).append(item);
  }
  const note=document.createElement("p");note.id="learned-note";note.hidden=true;
  el("match-form").append(note);
  const describe=()=>{
    const pick=learned.find(general=>general.value===el("blue").value||general.value===el("red").value);
    note.hidden=!pick;note.dataset.policy=pick?.policyId??"";
    note.textContent=pick?pick.description+" Runs in your browser; the server verifies the recording.":"";
  };
  for(const id of ["blue","red"])el(id).addEventListener("change",describe);
}
async function learnedMatch(learned){
  if(learned.problem){assign("status",learned.problem);return;}
  el("run").disabled=true;
  assign("status","Loading the learned general…");
  try{
    const {playLearnedArenaMatch}=await import("../../src/live-ai/arena");
    const match=await playLearnedArenaMatch(learned.request,{onProgress:fraction=>assign("status","The learned general is fighting · "+Math.round(fraction*100)+"%")});
    await request("verify",match.recording);
  }catch(error){assign("status","The learned general could not play: "+error.message);el("run").disabled=false;}
}
el("import").onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    if(file.size>8_000_000)throw new Error("Recording exceeds the import limit");
    await request("verify",JSON.parse(await file.text()));
  }catch(error){assign("status",error.message);}
  finally{event.target.value="";}
};
el("export").onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(record.recording)],{type:"application/json"}));
  const link=document.createElement("a");link.href=url;link.download="arena-"+record.digest.slice(0,12)+".json";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),500);
};
el("history").onchange=()=>selectRecord(history.get(el("history").value)??fixture,el("history").value);
el("renderer").onchange=()=>{
  if(mode()==="webgl"&&!renderers.webgl){
    try{renderers.webgl=webglRenderer(el("webgl"));}
    catch{el("renderer").value="sprites";assign("status","WebGL2 unavailable. Animated sprites remain available.");}
  }
  for(const id of ["sprites","webgl","original"])el(id).hidden=id!==mode();
};
function pause(value){
  paused=value;assign("pause",paused?"Play":"Pause");
  if(!paused&&tick>=record.frames.at(-1).tick)tick=record.frames[0].tick;
}
el("pause").onclick=()=>pause(!paused);
el("scrub").oninput=()=>{pause(true);tick=Number(el("scrub").value);};
el("units").onchange=()=>{selected=Number(el("units").value);};
el("cinematic").onclick=()=>theater.classList.toggle("cinema");
el("zoom-in").onclick=()=>zoom=clamp(zoom*1.3,.7,7);
el("zoom-out").onclick=()=>zoom=clamp(zoom/1.3,.7,7);
el("study").onchange=()=>{zoom=el("study").value==="battle"?1:1.75;};
theater.onwheel=event=>{event.preventDefault();zoom=clamp(zoom*Math.exp(-event.deltaY*.0015),.7,7);};
theater.onpointerdown=event=>{
  if(event.target.tagName!=="CANVAS")return;
  theater.setPointerCapture(event.pointerId);drag={x:event.clientX,y:event.clientY,distance:0};
};
theater.onpointercancel=()=>{drag=undefined;};
theater.onpointermove=event=>{
  if(!drag)return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  const rect=theater.getBoundingClientRect(), scale=Math.min(rect.width/map.width,rect.height/map.height)*zoom;
  dest={x:clamp(dest.x-dx/scale,0,map.width),y:clamp(dest.y-dy/scale/Number(el("view").value),0,map.height)};
  drag={x:event.clientX,y:event.clientY,distance:drag.distance+Math.hypot(dx,dy)};
  if(drag.distance>4)el("camera").value="free";
};
theater.onpointerup=event=>{
  if(!drag)return;
  if(drag.distance<5){
    const rect=theater.getBoundingClientRect(), scale=Math.min(rect.width/map.width,rect.height/map.height)*zoom;
    const pitch=mode()==="original"?1:Number(el("view").value);
    const x=camera.x+(event.clientX-rect.left-rect.width/2)/scale;
    const y=camera.y+(event.clientY-rect.top-rect.height/2)/(scale*pitch);
    const closest=sample(record,tick).units.reduce((best,u)=>{
      const d=Math.hypot(x-u.x,y-u.y);
      return d<best.d&&u.alive?{u,d}:best;
    },{d:5,u:null}).u;
    if(closest){selected=closest.id;el("units").value=selected;}
  }
  drag=undefined;
};
function totals(frame,side){
  const units=frame.units.filter(u=>u.side===side), fit=units.filter(u=>u.alive&&!u.routing);
  return {personnel:units.reduce((sum,u)=>sum+u.alive,0),
    casualties:units.reduce((sum,u)=>sum+(u.killed??0)+(u.wounded??0),0),
    morale:fit.length?fit.reduce((sum,u)=>sum+u.morale,0)/fit.length:null};
}
function drawGraph(){
  const canvas=el("graph"),ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);
  const start=record.frames[0].tick, span=record.frames.at(-1).tick-start;
  const max=Math.max(...["blue","red"].map(side=>totals(record.frames[0],side).personnel));
  const maxControl=Math.max(1,...record.frames.map(f=>Math.max(f.control.blue,f.control.red)));
  for(const [index, side] of ["blue","red"].entries()){
    ctx.strokeStyle=index?"#ed9d81":"#9fcbf5";ctx.fillStyle=ctx.strokeStyle;
    ctx.font="13px 'Source Sans 3', sans-serif";ctx.fillText(side+" army",index*88+8,15);
    for(const key of ["personnel","control"]){
      ctx.setLineDash(key==="control"?[5,4]:[]);ctx.beginPath();
      record.frames.forEach((f,i)=>{
        const value=key==="control"?f.control[side]/maxControl:totals(f,side).personnel/max;
        const x=8+(f.tick-start)/Math.max(1,span)*(w-16),y=h-9-value*(h-35);
        if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
      });ctx.stroke();
    }
  }
  ctx.setLineDash([]);ctx.fillStyle="#dbcbb1";ctx.fillText("Dashed lines · objective control",w-222,15);
}
function analysis(frame){
  const unit=frame.units.find(u=>u.id===selected);
  if(unit)assign("inspection",labels[unit.kind]+" · "+unit.alive+" personnel · morale "+Math.round(unit.morale)+" · "+(unit.routing?"routing":unit.activity??"active"));
  assign("armies",["blue","red"].map(side=>{
    const a=totals(frame,side);
    return side.toUpperCase()+" · "+a.personnel+" personnel · "+a.casualties+" casualties · "+(a.morale===null?"no fit units":Math.round(a.morale)+" mean morale");
  }).join("  |  "));
  const online=record.recording?.version==="field-v5-online-v1";
  if(online||record.recording?.version==="arena-v2-match-v1"){
    const {scenario,battle}=online?{battle:record.recording}:record.recording;
    assign("decisions",online?"Verified Field V5 command stream":["blue","red"].map(side=>{
      const actor=(side==="blue")!==scenario.swapped?scenario.blue:scenario.red;
      const stat=record.metrics?.[side];
      return tacticalNames[actor]+(stat?" · "+stat.accepted+" accepted / "+stat.offered+" opportunities":"");
    }).join(" | "));
    el("orders").replaceChildren(...battle.commands.filter(command=>command.tick<=frame.tick).slice(-8).reverse().map(command=>{
      const item=document.createElement("li");
      item.textContent=(command.tick*stepSeconds).toFixed(1)+"s · "+command.side+" · "+command.action.type+" · formation "+(command.action.ids[0]+1);
      return item;
    }));
    return;
  }
  const entries=record.recording?.decisions;
  if(!entries){
    const tactical=record.recording?.version==="arena-tactical-replay-v1";
    assign("decisions",tactical?"Experimental v5 · stable movement · scripted player commands versus coordinated commander":
      "Generate or import a complete match to inspect recorded orders.");
    if(!tactical){el("orders").replaceChildren();return;}
    el("orders").replaceChildren(...record.events.filter(event=>event.tick<=frame.tick&&event.unit!==undefined&&
      ["formation_ready","charge_prepare","charge_hit","bayonet_hit","route","volley","cannon"].includes(event.type)).slice(-8).reverse()
      .map(event=>{const row=document.createElement("li");row.textContent=(event.tick*stepSeconds).toFixed(1)+"s · "+
        event.type.replaceAll("_"," ")+" · formation "+(event.unit+1);return row;}));
    return;
  }
  const {entrants,counts,decisionMs}=record.recording;
  assign("decisions",["blue","red"].map((side,i)=>{
    const label=names[entrants[record.recording.scenario.mirrored?1-i:i].id];
    const measured=decisionMs?.[side];
    return label+" · "+counts[side].commands+" commands / "+counts[side].opportunities+" opportunities"+
      (measured>0?" · "+(measured/counts[side].opportunities).toFixed(3)+" ms per choice":"");
  }).join("  |  "));
  const rows=entries.filter(d=>d.tick<=frame.tick&&(d.nativeOrders||d.action.kind!=="pass")).slice(-8).reverse();
  const events=record.events.filter(e=>e.tick<=frame.tick&&["route","charge","cannon","volley","rally"].includes(e.type)).slice(-3);
  el("orders").replaceChildren(...[...rows.map(d=>{
    const a=d.action;
    return d.seconds.toFixed(1)+"s · "+d.side+" · "+(a?a.kind+" · formation "+(a.unit+1):d.nativeOrders.length+" native order changes")+
      (d.components?.score!==undefined?" · "+Object.entries(d.components).map(([k,v])=>k+" "+v.toFixed(1)).join(" · "):"");
  }),...events.map(e=>(e.tick*stepSeconds).toFixed(1)+"s · "+e.type+" · formation "+(e.unit+1))].map(line=>{
    const li=document.createElement("li");li.textContent=line;return li;
  }));
}
let lastAnalysis=0;
function draw(now){
  const dt=clamp((now-last)/1000,0,.08);last=now;
  if(!paused)tick=Math.min(record.frames.at(-1).tick,tick+dt*Number(el("speed").value)/stepSeconds);
  if(tick>=record.frames.at(-1).tick&&!paused)pause(true);
  el("scrub").value=Math.floor(tick);
  const scene=el("study").value;
  const frame=scene==="battle"?sample(record,tick):study(scene==="large"?"line":scene,now/100,scene==="large"?25:0);
  if(el("camera").value==="follow")chase=frame.units.find(u=>u.id===selected);
  else if(el("camera").value==="action")chase=record.events.findLast(e=>e.tick<=tick&&tick-e.tick<38&&["cannon","charge","volley"].includes(e.type))?.point;
  else chase=undefined;
  if(chase)dest={x:chase.x,y:chase.y};
  const ease=hold?1:1-Math.exp(-dt*6);
  camera={x:camera.x+(dest.x-camera.x)*ease,y:camera.y+(dest.y-camera.y)*ease};
  const canvas=el(mode()), rect=canvas.getBoundingClientRect(), dpr=Math.min(devicePixelRatio,1.5);
  const width=Math.round(rect.width*dpr),height=Math.round(rect.height*dpr);
  if(width&&height){
    const pitch=Number(el("view").value);
    if(mode()==="original"){
      paint(canvas,record.setup.size,{zoom,x:map.width/2-camera.x,y:map.height/2-camera.y},frame,tick,
        scene==="battle"&&el("effects").checked?record.events:[],{selected:[],clean:true, mode:record.setup.mode},
        record.setup.map,record.setup.generated);
    }else{
      if(canvas.width!==width)canvas.width=width;
      if(canvas.height!==height)canvas.height=height;
      const fidelity=el("fidelity").value;
      const visual=makeActors(frame,scene==="battle"&&el("effects").checked?record.events:[],tick,zoom,fidelity,
        scene!=="battle",el("faction").value,scene==="battle"?record:undefined);
      renderers[mode()].draw(map,frame,visual,{...camera,scale:Math.min(width/map.width,height/map.height)*zoom,pitch});
    }
  }
  const time=(tick*stepSeconds).toFixed(1);
  const owner=frame.objective??"unclaimed";
  assign("clock",scene==="battle"?time+"s · "+owner+" · "+((frame.control?.blue??0)*stepSeconds).toFixed(1)+" / "+((frame.control?.red??0)*stepSeconds).toFixed(1)+"s":"Synthetic display study");
  if(now-lastAnalysis>180||hold){lastAnalysis=now;analysis(frame);}
}
function loop(now){if(!hold)draw(now);requestAnimationFrame(loop);}
window.previewBattlefield=(state)=>{
  hold=true;
  el("renderer").value=state.renderer??"sprites";el("renderer").onchange();
  el("study").value=state.scene??"battle";
  el("view").value=String(state.pitch??.66);
  el("effects").checked=state.effects??true;el("fidelity").value=state.fidelity??"high";
  theater.classList.toggle("cinema",state.cinema??false);
  zoom=state.zoom??1;tick=state.tick??tick;
  dest={x:state.x??map.width/2,y:state.y??map.height/2};
  if(state.lockedCamera)camera={...dest};
  draw(performance.now());
};
// Offline promotional capture injects frames reproduced from a verified recording.
// The viewer still reads snapshots and never advances the simulation.
window.loadCinematicRecording=(recording,frames,events)=>processPayload({recording,frames,events});
window.cinematicFrameAt=tick=>sample(record,tick);
window.measureBattlefield=async state=>{
  window.previewBattlefield(state);
  const times=[], intervals=[];
  let previous;
  for(let i=0;i<110;i++){
    const now=await new Promise(resolve=>requestAnimationFrame(resolve));
    const start=performance.now();
    draw(now);
    if(i>=20){times.push(performance.now()-start);intervals.push(now-previous);}
    previous=now;
  }
  const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
  return {fps:1000/mean(intervals),frameMs:mean(times),p95Ms:[...times].sort((a,b)=>a-b)[Math.floor(times.length*.95)]};
};
async function loadLearningResults(){
  const panel=document.createElement("section"), heading=document.createElement("h2"), note=document.createElement("p");
  panel.className="panel";heading.textContent="Experimental learning results";
  panel.append(heading,note);
  el("tournament").after(panel);
  try{
    const response=await fetch("/arena-local/v2/pilot");
    if(!response.ok)throw Error("Missing report");
    const report=await response.json();
    const rows=[["Field V2 PPO","Trained reinforcement learning","ppo"],
      ["Uniform masked","Experimental random reference","uniform-masked"]].map(([name,type,id])=>{
      const matches=report.matches.filter(match=>match.policy===id);
      const wins=matches.filter(match=>match.result.winner===match.scenario.side).length;
      const draws=matches.filter(match=>match.result.winner===null).length;
      const decisions=matches.reduce((sum,match)=>sum+match.decisions,0);
      const latency=matches.reduce((sum,match)=>sum+match.latencyMs,0)/decisions;
      return [name,type,wins,draws,matches.length-wins-draws,latency.toFixed(3)+" ms"];
    });
    note.textContent="Offline 4v4 pilot on held-out scenarios. These agents are separate from the handcrafted standings and unavailable for live play.";
    const provenance=document.createElement("p");
    provenance.textContent="Final checkpoint "+report.checkpointSha256.slice(0,12)+" · "+report.training.decisions+" training decisions · "+report.protocol;
    panel.append(table(["General","Category","Wins","Draws","Losses","Mean policy time"],rows),provenance);
  }catch{
    note.textContent="Offline pilot results are currently unavailable.";
  }
}
function collapsible(title,content){
  const node=document.createElement("details"),summary=document.createElement("summary");
  summary.textContent=title;node.append(summary,content);
  return node;
}
function table(head,rows){
  const node=document.createElement("table"), header=node.createTHead().insertRow(), body=node.createTBody();
  for(const value of head){const cell=document.createElement("th");cell.scope="col";cell.textContent=value;header.append(cell);}
  for(const row of rows){const tr=body.insertRow();for(const value of row)tr.insertCell().textContent=value;}
  return node;
}
fetch(v2?"/arena-local/v2/benchmark":"/arena-local/benchmark").then(async response=>{
  if(!response.ok)throw Error("No tournament output available.");
  const bench=await response.json();
  if(v2){
    el("group").replaceChildren(option("v2","V2 · Equal action budget"));
    const note=document.createElement("p");
    note.textContent=bench.matches.length+" development matches · provisional Elo · one order per decision";
    el("standings").replaceChildren(note,table(["General","Wins","Draws","Losses","Elo","Accepted","Rejected","Mean decision"],
      bench.table.map(row=>[tacticalNames[row.id],row.wins,row.draws,row.losses,Math.round(row.elo),row.accepted,row.rejected,
        (row.policyMs/row.offered).toFixed(3)+" ms"])),
    table(["Head-to-head",...bench.table.map(row=>tacticalNames[row.id])],bench.table.map(row=>
      [tacticalNames[row.id],...bench.table.map(other=>{
        const data=bench.matchup[row.id][other.id];
        return data?data.wins+"/"+data.draws+"/"+data.losses:"—";
      })])),
      collapsible("Recent development matches",table(["Development seed","Map","Size","Blue","Red","Winner"],bench.matches.slice(-12).map(({scenario,winner})=>
        [scenario.seed,scenario.map,scenario.size,tacticalNames[scenario.swapped?scenario.red:scenario.blue],
          tacticalNames[scenario.swapped?scenario.blue:scenario.red],winner??"draw"]))));
    return;
  }
  el("group").replaceChildren(...bench.groups.map(g=>option(g.id,g.id==="equal-budget-v1"?"V3 · Equal action budget":"V3 · Native reference")));
  el("group").onchange=()=>{
    const group=bench.groups.find(g=>g.id===el("group").value);
    const note=document.createElement("p");
    note.textContent=group.matches.length+" matches · Blue wins "+group.sides.blue+" · Red wins "+group.sides.red+" · Draws "+group.sides.draws;
    const sorted=group.standings.slice().sort((a,b)=>b.points-a.points);
    const pct=x=>Math.round(x*100)+"%";
    el("standings").replaceChildren(note,
      table(["General","Wins","Draws","Losses","Elo","Score","Seed range"],sorted.map(row=>{
        const range=group.pairedScores[row.id];
        return [names[row.id],row.wins,row.draws,row.losses,Math.round(row.elo),pct(row.score),pct(range.min)+"–"+pct(range.max)];
      })),
      table(["Head-to-head score",...sorted.map(r=>names[r.id])],sorted.map(row=>[names[row.id],...sorted.map(other=>{
        const cell=group.matchups[row.id][other.id];return cell?pct(cell.score)+" ("+cell.wins+"/"+cell.draws+"/"+cell.losses+")":"—";
      })])));
  };
  el("group").onchange();
}).catch(error=>assign("standings",error.message));

selectRecord(fixture,"fixture");pause(paused);requestAnimationFrame(loop);
