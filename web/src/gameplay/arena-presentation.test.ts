// @ts-nocheck -- experimental viewer modules are plain JavaScript, exercised by Vitest.
import { describe, expect, it } from "vitest";
import { combatOffsets, position, stableFacing } from "../../experimental/battlefield/motion.js";
import { casualties, makeActors, sample } from "../../experimental/battlefield/scene.js";

const unit=(tick,overrides={})=>({id:0,side:"blue",kind:"line",x:tick<2?0:tick-1,y:0,facing:0,
  alive:100,killed:0,activity:tick<2?"holding":"marching",...overrides});
const frame=(tick,units=[unit(tick)])=>({tick,units,objective:null,control:{blue:0,red:0}});

describe("recorded visual motion",()=>{
  it("holds still, accelerates from rest and reaches recorded positions",()=>{
    expect(position(0,0,0,1,.5)).toEqual({value:0,speed:0});
    const start=position(0,0,1,2,0),mid=position(0,0,1,2,.5);
    expect(start.speed).toBe(0);
    expect(mid.value).toBeGreaterThan(0);
    expect(position(0,0,1,2,1).value).toBe(1);
    const record={frames:[0,1,2,3].map(t=>frame(t))};
    expect(sample(record,.5).units[0].visualSpeed).toBe(0);
    expect(sample(record,2.5).units[0].visualSpeed).toBeGreaterThan(0);
  });

  it("smooths facing across the angle wrap and separates only opposing close formations",()=>{
    const frames=[3.07,3.12,-3.13,-3.09,3.13].map((angle,t)=>frame(t,[unit(t,{facing:angle})]));
    expect(Math.abs(stableFacing(frames,2,0))).toBeGreaterThan(3);
    const units=[unit(0,{x:10}),unit(0,{id:1,side:"red",x:12}),unit(0,{id:2,x:10})];
    const offsets=combatOffsets(units);
    expect(offsets.get(0).x).toBeLessThan(0);
    expect(offsets.get(1).x).toBeGreaterThan(0);
    expect(offsets.get(2).x).toBeLessThan(0);
  });

  it("lets rear ranks follow a recorded move without drifting after the stop",()=>{
    const frames=[0,1,2,3,4].map(t=>frame(t,[unit(t,{alive:120,x:t<2?0:t===4?2:t-1})]));
    const record={frames,events:[]};
    const moving=makeActors(sample(record,2.5),[],2.5,2,"high",false,"french",record).actors;
    const stopped=makeActors(sample(record,4),[],4,2,"high",false,"french",record).actors;
    expect(moving[6].x-moving[0].x).toBeLessThan(-.78);
    expect(stopped[6].x-stopped[0].x).toBeCloseTo(-.78,5);
    expect(stopped.every(actor=>actor.gait===0)).toBe(true);
  });

  it("keeps survivor slots fixed, and leaves event-based casualties stationary",()=>{
    const frames=[frame(0),frame(1),frame(2,[unit(2,{alive:95,killed:5})]),frame(3,[unit(3,{alive:95,killed:5})])];
    const event={id:4,tick:2,type:"volley",unit:1,target:0,point:{x:5,y:0},killed:5,wounded:0};
    const record={frames,events:[event]};
    const before=makeActors(sample(record,1),[],1,2,"high",false,"french",record);
    const falling=makeActors(sample(record,2.5),[event],2.5,2,"high",false,"french",record);
    const after=makeActors(sample(record,3),[event],3,2,"high",false,"french",record);
    const later=makeActors(sample(record,3),[],15,2,"high",false,"french",record);
    expect(before.actors.filter(actor=>actor.fallen)).toHaveLength(0);
    expect(after.actors.filter(actor=>actor.fallen)).toHaveLength(1);
    expect(falling.actors.find(actor=>actor.fallen)?.fallProgress).toBeLessThan(1);
    expect(after.actors.find(actor=>actor.fallen)?.x).toBe(later.actors.find(actor=>actor.fallen)?.x);
    expect(after.actors.find(actor=>actor.fallen)?.y).toBe(later.actors.find(actor=>actor.fallen)?.y);
    expect(casualties(record)).toHaveLength(1);
    expect(after.effects.some(effect=>effect.kind==="volley")).toBe(true);
    expect(later.effects).toHaveLength(0);
    expect(before.actors[0].x).toBeCloseTo(0);
  });

  it("anchors volley plumes to the firing direction at the recorded event",()=>{
    const frames=[frame(0,[unit(0,{facing:0})]),frame(1,[unit(1,{facing:Math.PI/2})]),
      frame(2,[unit(2,{facing:Math.PI/2})])];
    const event={id:7,tick:0,type:"volley",unit:0,point:{x:5,y:5}};
    const record={frames,events:[event]};
    const effects=makeActors(sample(record,1),[event],1,2,"high",false,"french",record).effects;
    expect(effects.filter(effect=>effect.kind==="volley")).toHaveLength(3);
    expect(effects.every(effect=>Math.abs(effect.x-6.5)<1e-6)).toBe(true);
  });
});
