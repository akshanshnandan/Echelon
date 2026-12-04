import * as THREE from "three";
import {clamp} from "./scene.js";

function parts(actor) {
  const {palette:p, kind, gait}=actor;
  const metal="#383b38", skin="#ce9a75", wood="#745236";
  const shapes=[];
  const add=(x,y,z,w,d,h,color)=>shapes.push({x,y,z,w,d,h,color});
  if(actor.fallen){
    const fall=actor.fallProgress,side=actor.pose===1?-1:1;
    add(-.3*fall,0,.28-.14*fall,.32+.44*fall,.3,.52-.34*fall,p.coat);
    add(.13+.5*fall,side*.07,.97-.78*fall,.22,.23,.2,skin);
    add(.14+.53*fall,side*.07,1.12-.95*fall,.24,.24,.16,metal);
    for(const y of [-.14,.14])add(-.22-.38*fall,y,.25-.12*fall,.13+.32*fall,.12,.38-.26*fall,p.trim);
    add(.12,side*.31,.3-.12*fall,.7,.045,.045,wood);
    return shapes;
  }
  if(kind==="field"||kind==="siege"){
    const s=kind==="siege"?1.35:1;
    add(-.18-actor.recoil,0,.59,s*1.55,.23,.22,metal);
    add(-.38,0,.38,1.22,.54,.2,wood);
    for(const y of [-.43,.43]){
      add(0,y,.37,.7,.12,.7,wood);
      add(0,y,.37,.3,.15,.3,metal);
    }
    return shapes;
  }
  const mounted=kind==="light"||kind==="heavy";
  const lift=mounted?.64:0;
  if(mounted){
    const hide=kind==="heavy"?"#39302c":"#8d634b";
    add(0,0,.58,1.08,.42,.48,hide);
    add(.45,0,.86,.37,.28,.45,hide);
    for(const x of [-.35,.37])for(const y of [-.14,.14])add(x+gait*.1*Math.sign(x*y),y,.27,.11,.12,.54,hide);
  }
  const coat=kind==="rifle"?"#455742":p.coat;
  for(const y of [-.095,.095])add(gait*y,y,.27+lift,.14,.13,.54,p.trim);
  const lean=(actor.attack??0)*.12-(actor.hit??0)*.13;
  add(lean,0,.66+lift-(actor.hit??0)*.06,.31,.35,.43,coat);
  add(.16,0,.69+lift,.035,.33,.08,p.trim);
  add(.05+lean,0,.98+lift-(actor.hit??0)*.1,.22,.23,.19,skin);
  add(.05+lean,0,1.13+lift-(actor.hit??0)*.1,.25,.24,.16*p.hat,metal);
  if(kind==="elite"||kind==="heavy")add(.04,0,1.26+lift,.15,.09,.18,p.cuff);
  add(.1,.21,.72+lift,.32,.12,.13,p.cuff);
  if(kind==="archer")add(.25,.22,.84,.12,.12,.7,wood);
  else if(kind!=="crew")add(actor.fire?.42:.27+(actor.attack??0)*.24,.22,(kind==="pike"?1.06:.78)+lift,
    kind==="pike"?1.24:.64+(actor.attack??0)*.26,.055,.055,kind==="pike"?wood:metal);
  if(actor.standard){
    add(0,-.31,1.1+lift,.045,.045,2.2,wood);
    add(0,-.53,1.91+lift,.045,.43,.33,p.flag);
    add(.026,-.53,1.91+lift,.045,p.device==="bars"?.33:.18,.095,p.trim);
    if(p.device==="cross")add(.026,-.53,1.91+lift,.045,.085,.27,p.trim);
  }
  return shapes;
}
function project(x,y,z,angle,pitch){
  const c=Math.cos(angle),s=Math.sin(angle);
  return [x*c-y*s,(x*s+y*c)*pitch-z*(1-pitch*.4)];
}
function boxFaces(part, angle, pitch, scale, x, y) {
  const {w,d,h,color}=part;
  const points=[];
  for(const z of [-h/2,h/2])for(const b of [-d/2,d/2])for(const a of [-w/2,w/2]){
    const [u,v]=project(part.x+a,part.y+b,part.z+z,angle,pitch);
    points.push([x+u*scale,y+v*scale]);
  }
  const faces=[[[0,1,5,4],.20],[[0,2,6,4],.29],[[1,3,7,5],.27],[[2,3,7,6],.13],[[4,5,7,6],0]];
  return faces.map(([indices, shade])=>({points:indices.map(i=>points[i]),shade,color}));
}
function polygon(ctx,points,color,shade=0){
  ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
  ctx.fillStyle=color;ctx.fill();
  if(shade){ctx.fillStyle="rgba(12,20,27,"+shade+")";ctx.fill();}
}
function footprint(ctx, feature){
  if(feature.points?.length){
    ctx.beginPath();feature.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();return true;
  }
  if(!feature.rx||!feature.ry)return false;
  ctx.beginPath();ctx.ellipse(feature.x,feature.y,feature.rx,feature.ry,0,0,Math.PI*2);return true;
}
const terrainTiles = new WeakMap();
function terrainTile(map) {
  if(terrainTiles.has(map))return terrainTiles.get(map);
  const canvas=document.createElement("canvas");
  canvas.width=Math.ceil(map.width*8);canvas.height=Math.ceil(map.height*8);
  const ctx=canvas.getContext("2d");
  ctx.scale(8,8);
  ctx.fillStyle="#697048";ctx.fillRect(0,0,map.width,map.height);
  let seed=7243;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<230;i++){
    const x=random()*map.width,y=random()*map.height,r=2+random()*9;
    const wash=ctx.createRadialGradient(x,y,0,x,y,r);
    wash.addColorStop(0,i%2?"#d8b87549":"#233e354d");
    wash.addColorStop(1,"#56654400");
    ctx.fillStyle=wash;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  for(let i=0;i<12500;i++){
    const x=random()*map.width,y=random()*map.height;
    ctx.fillStyle=i%3===0?"#cebd7c21":i%3===1?"#293a2b31":"#a6a45a22";
    ctx.fillRect(x,y,.08+random()*.45,.08+random()*.27);
  }
  for(const f of map.features){
    if(!footprint(ctx,f))continue;
    const type=f.kind??f.type??f.ground;
    ctx.save();ctx.clip();
    const color={woods:"#294735",marsh:"#465f52",hill:"#8d8254",road:"#bc9c6d"}[type]??"#817951";
    if(f.rx&&f.ry){
      ctx.save();ctx.translate(f.x,f.y);ctx.scale(f.rx,f.ry);
      const wash=ctx.createRadialGradient(0,0,.26,0,0,1);
      wash.addColorStop(0,color+"e4");wash.addColorStop(.72,color+"95");wash.addColorStop(1,color+"00");
      ctx.fillStyle=wash;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    if(type==="road"&&f.rx&&f.ry){
      ctx.lineCap="round";
      for(const offset of [-.41,.41]){
        ctx.strokeStyle="#cfac7770";ctx.lineWidth=.36;ctx.beginPath();
        const vertical=f.ry>f.rx;
        for(let i=0;i<=40;i++){
          const along=(i/20)-1, turn=Math.sin(along*5)*.85+offset;
          const x=f.x+(vertical?turn:along*f.rx),y=f.y+(vertical?along*f.ry:turn);
          if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        }
        ctx.stroke();
      }
    }
    if(type==="woods"){
      const spots=Array.from({length:Math.round(f.rx*f.ry*2)},()=>{
        const a=random()*Math.PI*2,r=Math.sqrt(random());
        return {x:f.x+Math.cos(a)*r*f.rx,y:f.y+Math.sin(a)*r*f.ry,
          radius:.37+random()*.68, shade:Math.floor(random()*3)};
      }).sort((a,b)=>a.y-b.y);
      for(const {x,y,radius:r,shade} of spots){
        ctx.fillStyle="#24353082";ctx.beginPath();ctx.ellipse(x+.38,y+.42,r*1.16,r*.77,-.25,0,Math.PI*2);ctx.fill();
        for(let cluster=0;cluster<4;cluster++){
          ctx.fillStyle=["#354732","#4b5e38","#687147"][Math.min(2,Math.floor((cluster+shade)/2))];
          ctx.beginPath();ctx.arc(x+Math.sin(cluster*2.4)*r*.48,y+Math.cos(cluster*2.4)*r*.4,r*(.52+cluster*.05),0,Math.PI*2);ctx.fill();
        }
        ctx.fillStyle="#9f9a5c63";ctx.beginPath();ctx.arc(x-.18*r,y-.29*r,r*.31,0,Math.PI*2);ctx.fill();
      }
    }
    ctx.restore();
  }
  terrainTiles.set(map,canvas);return canvas;
}
function smoke(ctx,e,scale, x,y){
  const dust=e.kind==="dust"||e.kind==="clash"||e.kind==="charge_hit";
  const cannon=e.kind==="cannon";
  const radius=(dust?.5:cannon?1.5:1.25)+(dust?1.3:cannon?5.3:4.2)*e.age;
  const driftX=e.age*(cannon?1.7:1.1),driftY=-e.age*(dust?.3:1.7);
  const alpha=(dust?.18:cannon?.66:.58)*Math.sin(Math.PI*Math.min(1,e.age*.65+.35))*(1-e.age);
  if(alpha<=0)return;
  x+=driftX*scale;y+=driftY*scale;
  const r=radius*scale;
  const g=ctx.createRadialGradient(x,y-r*.12,r*.04,x,y,r);
  const color=dust?"177,153,109":cannon?"187,186,172":"214,212,194";
  g.addColorStop(0,`rgba(${color},${alpha})`);
  g.addColorStop(.58,`rgba(${color},${alpha*.55})`);
  g.addColorStop(1,`rgba(${color},0)`);
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  if(!dust&&e.age>.06){
    for(let i=0;i<2;i++){
      const side=((e.id??0)+i)%2?1:-1;
      ctx.fillStyle=`rgba(${color},${alpha*.17})`;
      ctx.beginPath();ctx.ellipse(x+side*r*.3,y-r*(.25+i*.22),r*.42,r*.18,side*.2,0,Math.PI*2);ctx.fill();
    }
  }
}
const objectiveColor=side=>({blue:"#a8cfff",red:"#ffc3ae"}[side]??"#f1d180");
function objectives(map,frame){
  if(map.mode==="elimination")return [];
  if(map.mode==="multiple")return [.28,.5,.72].map((portion,index)=>({
    y:map.height*portion,radius:8,owner:frame.objectives?.[index],
  }));
  return [{y:map.height/2,radius:10,owner:frame.objective}];
}

export function spriteRenderer(canvas){
  const ctx=canvas.getContext("2d");
  const atlas=new Map();
  function draw(map,frame,visual,camera){
    const {width,height}=canvas, {scale,pitch,x,y}=camera;
    const screen=(a,b)=>[(a-x)*scale+width/2,(b-y)*scale*pitch+height/2];
    ctx.fillStyle="#21292a";ctx.fillRect(0,0,width,height);
    const [left,top]=screen(0,0);
    ctx.drawImage(terrainTile(map),left,top,map.width*scale,map.height*scale*pitch);
    for(const point of objectives(map,frame)){
      const [cx,cy]=screen(map.width/2,point.y);
      ctx.strokeStyle=objectiveColor(point.owner);
      ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(cx,cy,point.radius*scale,point.radius*scale*pitch,0,0,Math.PI*2);ctx.stroke();
    }
    for(const actor of visual.actors.slice().sort((a,b)=>a.fallen===b.fallen?a.y-b.y:a.fallen?-1:1)){
      const [sx,sy]=screen(actor.x,actor.y);
      if(sx < -50||sy < -50||sx > width+50||sy > height+50)continue;
      const direction=Math.round(actor.angle/(Math.PI/8));
      const gait=Math.round(actor.gait*2)/2;
      const animation=Math.round((actor.attack??0)*3)/3,hit=Math.round((actor.hit??0)*3)/3;
      const fall=Math.round((actor.fallProgress??0)*3)/3;
      const key=[actor.kind,actor.palette.coat,direction,gait,actor.standard,!!actor.fire,!!actor.recoil,
        animation,hit,actor.fallen,actor.pose,fall,pitch].join("/");
      if(!atlas.has(key)){
        const tile=document.createElement("canvas");
        tile.width=tile.height=96;
        const tileCtx=tile.getContext("2d");
        const angle=direction*Math.PI/8;
        for(const part of parts({...actor,gait,attack:animation,hit,fallProgress:fall}).sort((a,b)=>project(a.x,a.y,0,angle,1)[1]-project(b.x,b.y,0,angle,1)[1]))
          for(const face of boxFaces(part,angle,pitch,24,48,67))polygon(tileCtx,face.points,face.color,face.shade);
        atlas.set(key,tile);
        if(atlas.size>850)atlas.delete(atlas.keys().next().value);
      }
      ctx.fillStyle=actor.fallen?"#17211d48":"#23302569";
      ctx.beginPath();ctx.ellipse(sx+scale*.11,sy,scale*(actor.fallen?.48:actor.kind==="heavy"||actor.kind==="light"?.59:.29),scale*.19,0,0,Math.PI*2);ctx.fill();
      ctx.drawImage(atlas.get(key),sx-2*scale,sy-67/24*scale+(actor.fallen?0:actor.gait*scale*.055),4*scale,4*scale);
    }
    for(const e of visual.effects){ const [sx,sy]=screen(e.x,e.y);smoke(ctx,e,scale,sx,sy); }
  }
  return {draw};
}

export function webglRenderer(canvas){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  renderer.setClearColor("#21292a");
  const scene=new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#fff0ce","#52645a",2.25));
  const sun=new THREE.DirectionalLight("#ffe2b1",2);
  sun.position.set(-30,50,-10);scene.add(sun);
  const camera3d=new THREE.OrthographicCamera(-1,1,1,-1,.1,350);
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),20000);
  mesh.frustumCulled=false;scene.add(mesh);
  const temp=new THREE.Object3D();
  const color=new THREE.Color();
  const textures=new WeakMap();
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial());
  ground.rotation.x=-Math.PI/2;scene.add(ground);
  const rings=Array.from({length:3},()=>{
    const ring=new THREE.Mesh(new THREE.RingGeometry(9.85,10,64),new THREE.MeshBasicMaterial({color:"#f1d180",side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2;scene.add(ring);return ring;
  });
  const effects=Array.from({length:64},()=>{
    const effect=new THREE.Mesh(new THREE.SphereGeometry(1,8,6),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false}));
    scene.add(effect);return effect;
  });
  let width=0,height=0;
  function draw(map,frame,visual,camera){
    if(canvas.width!==width||canvas.height!==height){
      width=canvas.width;height=canvas.height;renderer.setSize(width,height,false);
    }
    if(!textures.has(map)){
      const t=new THREE.CanvasTexture(terrainTile(map));t.colorSpace=THREE.SRGBColorSpace;textures.set(map,t);
    }
    if(ground.material.map!==textures.get(map)){
      ground.material.map=textures.get(map);ground.material.needsUpdate=true;
    }
    ground.position.set(map.width/2,-.03,map.height/2);
    ground.scale.set(map.width,map.height,1);
    const points=objectives(map,frame);
    rings.forEach((ring,index)=>{
      const point=points[index];ring.visible=!!point;
      if(!point)return;
      ring.position.set(map.width/2,0,point.y);
      ring.scale.setScalar(point.radius/10);
      ring.material.color.set(objectiveColor(point.owner));
    });
    const {scale,pitch,x,y}=camera;
    camera3d.left=-width/(scale*2);camera3d.right=-camera3d.left;
    camera3d.top=height/(scale*2);camera3d.bottom=-camera3d.top;
    camera3d.position.set(x,100*pitch,y+100*Math.sqrt(1-pitch*pitch));
    camera3d.lookAt(x,0,y);camera3d.updateProjectionMatrix();
    let count=0;
    for(const a of visual.actors){
      if(Math.abs(a.x-x)>width/scale/2+4||Math.abs(a.y-y)>height/scale/2/pitch+4)continue;
      const c=Math.cos(a.angle),s=Math.sin(a.angle);
      for(const p of parts(a)){
        if(count>=mesh.instanceMatrix.count)break;
        temp.position.set(a.x+p.x*c-p.y*s,p.z,a.y+p.x*s+p.y*c);
        temp.scale.set(p.w,p.h,p.d);temp.rotation.y=-a.angle;temp.updateMatrix();
        mesh.setMatrixAt(count,temp.matrix);mesh.setColorAt(count,color.set(p.color));count++;
      }
    }
    mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    effects.forEach((effect,index)=>{
      const e=visual.effects[index];effect.visible=!!e;
      if(!e)return;
      const dust=e.kind==="dust"||e.kind==="clash"||e.kind==="charge_hit";
      effect.position.set(e.x+e.age*(dust?.5:1.2),.4+e.age*(dust?.2:2),e.y-e.age*.3);
      effect.scale.setScalar((dust?.3:.55)+e.age*(dust?1.4:e.kind==="cannon"?4:3));
      effect.material.opacity=clamp(1-e.age,0,1)*(dust?.12:.27);
      effect.material.color.set(dust?"#b39b77":e.kind==="cannon"?"#bcbbae":"#d5d1bf");
    });
    renderer.render(scene,camera3d);
  }
  return {draw};
}
