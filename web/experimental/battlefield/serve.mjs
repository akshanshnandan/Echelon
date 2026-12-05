import { createServer } from "../../node_modules/vite/dist/node/index.js";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const report = new URL("../../../docs/experimental-battlefield/benchmark.json", import.meta.url);
const v2Report = new URL("../../../docs/phase38a/benchmark.json", import.meta.url);
const v2Showcase = new URL("../../../docs/phase38a/showcase.json", import.meta.url);
const candidateShowcase = new URL("../../../docs/phase38c/showcase.json", import.meta.url);
const pilotReport = new URL("../../../docs/phase38b/pilot-results.json", import.meta.url);
const publish = process.argv.includes("--benchmark");
const port = Number(process.env.ECHELON_ARENA_PORT ?? 5184);
const origin = `http://127.0.0.1:${port}`;
let busy=false;
const server = await createServer({ root, configFile:false, cacheDir:"node_modules/.vite-arena",
  optimizeDeps:{noDiscovery:true,include:[]},
  plugins:publish?[]:[{name:"local-arena",configureServer(vite){vite.middlewares.use(handleArena);}}],
  server:{
  host:"127.0.0.1",port,strictPort:true,middlewareMode:publish,watch:publish?null:undefined,hmr:false,
}});
const load = name => server.ssrLoadModule("/src/field-arena/"+name+".ts");
if(publish){
  try{
    const { controlledTournament } = await load("tournament");
    const bench=controlledTournament([1000,1001,1002,1003],[4,8,15]);
    await writeFile(report,JSON.stringify(bench));
    for(const group of bench.groups) console.log(group.id,group.matches.length,group.sides,
      Math.round(group.ticks*1000/group.wallMs)+" ticks/s",group.standings);
  }finally{await server.close();}
}else{
  await server.listen();
  console.log(origin+"/experimental/battlefield/");
}

function thin(match){
    const {frames,...recording}=match;
    return {recording,frames:frames.filter(frame=>frame.tick%3===0||frame.tick===match.final.tick)};
}
function viewV2(result){
    if(result.frames.length<500)return result;
    const last=result.frames.at(-1)?.tick;
    return {...result,frames:result.frames.filter(frame=>frame.tick%3===0||frame.tick===last)};
}
async function handleArena(req,res,next){
    const path=req.url?.split("?")[0];
    if(!["/arena-local/match","/arena-local/verify","/arena-local/benchmark","/arena-local/v2/match","/arena-local/v2/benchmark","/arena-local/v2/showcase","/arena-local/v2/pilot","/arena-local/v2/candidate-showcase"].includes(path)) return next();
    res.setHeader("Content-Type","application/json");
    if(path.endsWith("/benchmark")&&req.method==="GET"){
      try{res.end(await readFile(path.includes("/v2/")?v2Report:report));}catch{res.statusCode=404;res.end(JSON.stringify({error:"Benchmark has not been generated"}));}
      return;
    }
    if(path==="/arena-local/v2/pilot"&&req.method==="GET"){
      try{res.end(await readFile(pilotReport));}catch{res.statusCode=404;res.end(JSON.stringify({error:"Pilot results are unavailable"}));}
      return;
    }
    if(path==="/arena-local/v2/candidate-showcase"&&req.method==="GET"){
      try{res.end(await readFile(candidateShowcase));}catch{res.statusCode=404;res.end(JSON.stringify({error:"Candidate showcase is unavailable"}));}
      return;
    }
    if(path==="/arena-local/v2/showcase"&&req.method==="GET"){
      try{res.end(await readFile(v2Showcase));}catch{res.statusCode=404;res.end(JSON.stringify({error:"Showcase has not been generated"}));}
      return;
    }
    if(req.method!=="POST"||req.headers.origin!==origin){
      res.statusCode=403;res.end(JSON.stringify({error:"Local Arena requests only"}));return;
    }
    if(busy){res.statusCode=429;res.end(JSON.stringify({error:"An Arena match is already running"}));return;}
    busy=true;
    try{
      const chunks=[];let length=0;
      for await(const chunk of req){
        length+=chunk.length;
        if(length>8_000_000)throw new Error("Arena recording exceeds the local import limit");
        chunks.push(chunk);
      }
      const data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if(path==="/arena-local/v2/match"||path.endsWith("/verify")&&data.version==="arena-v2-match-v1"){
        const {playV2,reproduceV2}=await server.ssrLoadModule("/src/arena-v2/runner.ts");
        const result=path.endsWith("/verify")?reproduceV2(data):playV2({
          seed:data.seed,size:data.size,map:data.map,blue:data.blue,red:data.red,cadence:10,swapped:false,
        },true);
        if(path.endsWith("/match")){
          const {verifyOnline}=await server.ssrLoadModule("/src/multiplayer/match.ts");
          verifyOnline(result.recording.battle);
        }
        res.end(JSON.stringify(viewV2(result)));
        return;
      }
      if(path.endsWith("/verify")&&data.version==="field-v5-online-v1"){
        const {onlineRecordingView}=await server.ssrLoadModule("/src/arena-v2/recording-view.ts");
        res.end(JSON.stringify(onlineRecordingView(data)));
        return;
      }
      const {playMatch,reproduceMatch}=await load("runner");
      if(path.endsWith("/verify")){
        // Capture frames from trusted replay simulation, never from submitted data.
        if(data.version==="arena-tactical-replay-v1"){
          const {reproduceTactical}=await load("tactical-replay");
          res.end(JSON.stringify(reproduceTactical(data)));
        }else res.end(JSON.stringify(thin(reproduceMatch({...data,frames:[]},true))));
      }else{
        const {developmentGrid}=await load("scenarios");
        const {builtin}=await load("agents");
        const {competitiveIds}=await load("competitive");
        const {seed,size,map,blue,red}=data;
        if(![4,8,15].includes(size)||!["crossroads","orchard"].includes(map)||
          ![...competitiveIds,"scripted"].includes(blue)||!competitiveIds.includes(red))throw new Error("Invalid match parameters");
        const scenario=developmentGrid([seed],[size]).find(item=>item.setup.map===map&&!item.mirrored);
        res.end(JSON.stringify(thin(playMatch(scenario,[builtin(blue),builtin(red)],true))));
      }
    }catch(error){
      res.statusCode=400;
      res.end(JSON.stringify({error:error instanceof Error?error.message:"Arena request failed"}));
    }finally{busy=false;}
}
