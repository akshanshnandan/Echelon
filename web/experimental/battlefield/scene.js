import { catalog } from "../../src/gameplay/catalog";
import { dimensions } from "../../src/gameplay/field";
import { patches } from "../../src/gameplay/terrain";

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
export const resolveMap = setup => ({ ...dimensions(setup.size), features: patches(setup.size, setup.map ?? "crossroads") });
export function sample(record,tick) {
  const frames = record.frames;
  let lo=0, hi=frames.length-1;
  while(lo<hi) {const mid=Math.ceil((lo+hi)/2);if(frames[mid].tick<=tick)lo=mid;else hi=mid-1;}
  const from=frames[lo], to=frames[lo+1];
  if (!to) return from;
  const t=clamp((tick-from.tick)/(to.tick-from.tick),0,1);
  return {...from, units:from.units.map((u,i)=>{
    const next=to.units[i];
    const angle=Math.atan2(Math.sin(next.facing-u.facing),Math.cos(next.facing-u.facing));
    return {...u,x:mix(u.x,next.x,t),y:mix(u.y,next.y,t),facing:u.facing+angle*t};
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

export function makeActors(frame, events, tick, zoom, fidelity, demo, faction) {
  const march = new Set(["marching","charging","withdrawing","routing"]);
  const actors=[];
  const flash = events.filter(e=>["volley","cannon","charge_hit"].includes(e.type) && tick-e.tick>=0 && tick-e.tick<8);
  for(const unit of frame.units) {
    if(!unit.alive) continue;
    const max=catalog[unit.kind]?.people??120;
    const cap = fidelity==="low" ? 6 : zoom<1.35 ? 8 : zoom<2.6 ? 15 : 24;
    const count=Math.max(1,Math.ceil(cap*unit.alive/max));
    const moving=march.has(unit.activity);
    const layout=unit.formation ?? (moving && !unit.routing ? "column" : "line");
    const palette=factions[demo ? faction : unit.side==="blue"?"french":"british"];
    const crew=unit.kind==="field"||unit.kind==="siege";
    if(crew) actors.push({x:unit.x,y:unit.y,angle:unit.facing,kind:unit.kind,palette,gait:0,standard:false,
      recoil: flash.some(e=>e.unit===unit.id&&tick-e.tick<2)? .35:0});
    const slots=formationSlots(unit.kind,layout,crew?Math.min(5,count):count);
    const previous=formationSlots(unit.kind,unit.previousFormation??(layout==="column"?"line":"column"),slots.length);
    const blend=unit.transition??clamp((tick-(unit.lastMove??-20)+1)*.35,0,1);
    slots.forEach(([x,y,angle],i)=>{
      if (crew) x-=1.35;
      if (!crew && (unit.previousFormation || moving && tick-(unit.lastMove??-20)>1)) {
        x=mix(previous[i][0],x,blend);
        y=mix(previous[i][1],y,blend);
      }
      if (unit.routing) { x+=(Math.sin(i*2.7)*1.15); y+=(Math.cos(i*3)*1.3); }
      const c=Math.cos(unit.facing), s=Math.sin(unit.facing);
      actors.push({ x:unit.x+x*c-y*s, y:unit.y+x*s+y*c, angle:unit.facing+angle,
        kind:crew?"crew":unit.kind,palette,gait:moving?Math.sin(tick*(unit.activity==="charging"?1.9:1.1)+i*.8):0,
        fire:flash.some(e=>e.unit===unit.id&&tick-e.tick<2), standard:i===0&&!crew&&cap>6 });
    });
  }
  return { actors, effects:flash.filter(e=>e.point).map(e=>({...e.point,age:(tick-e.tick)/8,kind:e.type})) };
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
