import { catalog } from "../../src/gameplay/catalog";
import { dimensions } from "../../src/gameplay/field";
import { patches } from "../../src/gameplay/terrain";
import { generateBattlefield } from "../../src/gameplay/battlefield-generator";
import { angleDelta, combatOffsets, phaseOffset, position, pulse, stableFacing } from "./motion.js";

export const factions = {
  french: { name: "French", coat: "#31567b", cuff: "#b94e42", trim: "#e1d9bd", flag: "#326195", device: "diamond", hat: 1 },
  british: { name: "British", coat: "#a34539", cuff: "#d4b358", trim: "#eee2c3", flag: "#9f382e", device: "cross", hat: .78 },
  prussian: { name: "Prussian", coat: "#243956", cuff: "#ae4343", trim: "#cbcad0", flag: "#d6d4bd", device: "bars", hat: .94 },
};
export const kinds = ["line", "elite", "rifle", "pike", "archer", "light", "heavy", "field", "siege"];
export const labels = { line:"Line infantry", elite:"Elite infantry", rifle:"Rifle infantry", pike:"Pikemen", archer:"Archers",
  light:"Light cavalry", heavy:"Heavy cavalry", field:"Field artillery", siege:"Heavy artillery" };
const mix = (a,b,f) => a+(b-a)*f;
export const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
export const resolveMap = setup => ({ ...dimensions(setup.size), mode:setup.mode,
  features:setup.generated?generateBattlefield(setup.size,setup.generated):patches(setup.size,setup.map??"crossroads") });
const paletteFor = unit => factions[{france:"french",britain:"british",prussia:"prussian"}[unit.faction] ??
  (unit.side==="blue"?"french":"british")];
export function sample(record,tick) {
  const frames = record.frames;
  let lo=0, hi=frames.length-1;
  while(lo<hi) {const mid=Math.ceil((lo+hi)/2);if(frames[mid].tick<=tick)lo=mid;else hi=mid-1;}
  const from=frames[lo], to=frames[lo+1];
  if (!to) return {...from,units:from.units.map(unit=>({...unit,visualSpeed:0}))};
  const t=clamp((tick-from.tick)/(to.tick-from.tick),0,1);
  return {...from, units:from.units.map((u,i)=>{
    const next=to.units[i];
    const previous=frames[Math.max(0,lo-1)].units[i],following=frames[Math.min(frames.length-1,lo+2)].units[i];
    const x=position(previous.x,u.x,next.x,following.x,t);
    const y=position(previous.y,u.y,next.y,following.y,t);
    const facing=stableFacing(frames,lo,i), endFacing=stableFacing(frames,lo+1,i);
    const duration=(u.pendingFormation==="square"||u.formation==="square"?14:8)-(u.faction==="prussia"?2:0);
    const transition=u.pendingFormation?{formation:u.pendingFormation,previousFormation:u.formation,
      transition:clamp(1-(u.formationUntil-tick)/duration,0,1)}:{};
    return {...u,...transition,x:x.value,y:y.value,facing:facing+angleDelta(facing,endFacing)*t,
      visualSpeed:Math.hypot(x.speed,y.speed)/Math.max(1,to.tick-from.tick)};
  })};
}

export function formationSlots(kind, layout, count) {
  const width = layout === "column" ? 2 : kind === "light" || kind === "heavy" ? 4 : 6;
  return Array.from({length:count},(_,i)=>{
    if (layout==="square") {
      const edge=i%4, t=(Math.floor(i/4)%5-2)*.75, d=2.25;
      return [[d,t,0],[-t,d,Math.PI/2],[-d,-t,Math.PI],[t,-d,-Math.PI/2]][edge];
    }
    return [-Math.floor(i/width)*.78,(i%width-(Math.min(width,count)-1)/2)*.72,0];
  });
}

const casualtyCache=new WeakMap();
const eventFacingCache=new WeakMap();
function eventFacing(record,event,fallback){
  if(!record)return fallback;
  if(!eventFacingCache.has(record))eventFacingCache.set(record,new Map());
  const cache=eventFacingCache.get(record);
  if(cache.has(event.id))return cache.get(event.id);
  const frames=record.frames;
  let lo=0,hi=frames.length-1;
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(frames[mid].tick<=event.tick)lo=mid;else hi=mid-1;}
  const facing=frames[lo].units.find(unit=>unit.id===event.unit)?.facing??fallback;
  cache.set(event.id,facing);return facing;
}
export function casualties(record) {
  if(casualtyCache.has(record))return casualtyCache.get(record);
  const fallen=[];
  const frames=record.frames;
  for(const event of record.events){
    if(!event.killed||event.killed<1||event.target===undefined||event.tick<frames[0].tick||fallen.length>=120)continue;
    let lo=0,hi=frames.length-1;
    while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(frames[mid].tick<=event.tick)lo=mid;else hi=mid-1;}
    const target=frames[lo].units.find(unit=>unit.id===event.target);
    if(!target)continue;
    const slots=formationSlots(target.kind,target.formation??"line",24);
    const total=Math.min(2,Math.ceil(event.killed/9),120-fallen.length);
    for(let i=0;i<total;i++){
      const index=(event.id*7+i*11)%slots.length,[dx,dy]=slots[index];
      const c=Math.cos(target.facing),s=Math.sin(target.facing);
      fallen.push({x:target.x+dx*c-dy*s,y:target.y+dx*s+dy*c,
        angle:target.facing+((event.id+i)%2?.55:-.55),kind:target.kind,side:target.side,faction:target.faction,
        tick:event.tick,pose:(event.id+i)%3,id:event.id*3+i});
    }
  }
  casualtyCache.set(record,fallen);return fallen;
}
export function makeActors(frame, events, tick, zoom, fidelity, demo, faction, record) {
  const actors=[];
  const delayed=new Map();
  const unitAt=(id,delay)=>{
    if(!record||!delay)return frame.units.find(unit=>unit.id===id);
    if(!delayed.has(delay))delayed.set(delay,sample(record,Math.max(record.frames[0].tick,tick-delay)));
    return delayed.get(delay).units.find(unit=>unit.id===id);
  };
  const recent=events.filter(e=>tick-e.tick>=0&&tick-e.tick<28);
  const impacts=recent.filter(e=>["volley","cannon","arrows","clash","charge_hit","bayonet_hit"].includes(e.type)&&tick-e.tick<3);
  const offsets=combatOffsets(frame.units);
  for(const unit of frame.units) {
    if(!unit.alive) continue;
    const max=catalog[unit.kind]?.people??120;
    const cap = fidelity==="low" ? 6 : zoom<1.35 ? 8 : zoom<2.6 ? 15 : 24;
    const count=Math.max(1,Math.ceil(cap*unit.alive/max));
    const speed=demo&&unit.activity==="marching"?1:clamp((unit.visualSpeed??0)/.45,0,1);
    // v3 has no formation state. Inferred line/column switching on activity made
    // every brief stop rearrange the entire visual regiment.
    const layout=unit.formation??"line";
    const palette=demo?factions[faction]:paletteFor(unit);
    const crew=unit.kind==="field"||unit.kind==="siege";
    const offset=offsets.get(unit.id)??{x:0,y:0};
    const attack=impacts.find(e=>e.unit===unit.id),reaction=impacts.find(e=>e.target===unit.id&&((e.killed??0)+(e.wounded??0)>0));
    if(crew) actors.push({x:unit.x+offset.x,y:unit.y+offset.y,angle:unit.facing,kind:unit.kind,palette,gait:0,standard:false,
      recoil:attack&&attack.type==="cannon"?pulse(tick-attack.tick,2)*.35:0});
    const slots=formationSlots(unit.kind,layout,crew?Math.min(5,cap):cap);
    const previous=unit.previousFormation?formationSlots(unit.kind,unit.previousFormation,slots.length):null;
    const blend=unit.transition??1;
    slots.slice(0,count).forEach(([x,y,angle],i)=>{
      const row=layout==="column"?Math.floor(i/2):Math.floor(i/(unit.kind==="light"||unit.kind==="heavy"?4:6));
      const delay=crew?0:Math.min(.4,row*.12);
      const pose=unitAt(unit.id,delay)??unit;
      if (crew) x-=1.35;
      if (!crew && previous) {
        x=mix(previous[i][0],x,blend);
        y=mix(previous[i][1],y,blend);
      }
      if (unit.routing) { x+=Math.sin(i*2.7)*.55; y+=Math.cos(i*3)*.55; }
      const c=Math.cos(pose.facing), s=Math.sin(pose.facing);
      const strike=attack&&i<Math.min(3,count)&&["clash","charge_hit","bayonet_hit"].includes(attack.type)?pulse(tick-attack.tick,2):0;
      const hit=reaction&&i<Math.min(3,count)?pulse(tick-reaction.tick,2):0;
      const lunge=strike*.42;
      const actorSpeed=demo?speed:clamp((pose.visualSpeed??0)/.45,0,1);
      actors.push({ x:pose.x+offset.x+x*c-y*s+lunge*c, y:pose.y+offset.y+x*s+y*c+lunge*s,
        angle:pose.facing+angle,kind:crew?"crew":unit.kind,palette,
        gait:actorSpeed*Math.sin((tick-delay)*(unit.activity==="charging"?2.1:1.15)+phaseOffset(unit.id,i)),
        attack:strike,hit,fire:attack&&["volley","cannon","arrows"].includes(attack.type)&&tick-attack.tick<1.3,
        standard:i===0&&!crew&&cap>6 });
    });
    if(events.length&&speed>.3&&unit.kind!=="field"&&unit.kind!=="siege"){
      const age=((tick+unit.id)%4)/4;
      recent.push({type:"dust",point:{x:unit.x-unit.visualSpeed*Math.cos(unit.facing),y:unit.y-unit.visualSpeed*Math.sin(unit.facing)},
        dustAge:age,id:unit.id});
    }
  }
  if(record)for(const fallen of casualties(record)){
    if(fallen.tick>tick)continue;
    actors.push({...fallen,palette:paletteFor(fallen),
      fallen:true,fallProgress:clamp((tick-fallen.tick)/2,0,1),gait:0});
  }
  const effects=recent.filter(e=>e.point&&["volley","cannon","charge_hit","clash","dust"].includes(e.type))
    .flatMap(e=>{
      const age=e.type==="dust"?e.dustAge:(tick-e.tick)/(e.type==="cannon"?28:20);
      if(e.type!=="volley")return [{...e.point,age,kind:e.type,id:e.id}];
      const source=frame.units.find(unit=>unit.id===e.unit);
      const angle=eventFacing(record,e,source?.facing??0),c=Math.cos(angle),s=Math.sin(angle);
      return [-1,0,1].map((slot,i)=>({x:e.point.x+1.5*c-1.6*slot*s,
        y:e.point.y+1.5*s+1.6*slot*c,age,kind:e.type,id:e.id*3+i}));
    })
    .filter(e=>e.age>=0&&e.age<1).slice(-48);
  return { actors, effects };
}

export function study(layout,tick,large=0) {
  const units=Array.from({length:large?2*large:kinds.length},(_,i)=>{
    const kind=kinds[i%kinds.length], side=i<(large||5)?"blue":"red";
    return {id:i,kind,side,x:large?34+(i%10)*8:49+(i%3)*26,y:large?19+Math.floor(i/10)*13:32+Math.floor(i/3)*20,
      alive:catalog[kind]?.people??120,facing:side==="blue"?0:Math.PI,routing:false,formation:layout,
      previousFormation:layout==="line"?"column":"line",transition:clamp(tick/12,0,1),
      activity:layout==="column"?"marching":"holding",morale:90};
  });
  return {tick,units,control:{blue:0,red:0},objective:null};
}
