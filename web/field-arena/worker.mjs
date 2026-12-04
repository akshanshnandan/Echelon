import {createInterface} from "node:readline";
import {fileURLToPath} from "node:url";
import {createServer} from "vite";

const server=await createServer({root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,logLevel:"silent",
  optimizeDeps:{noDiscovery:true,include:[]},
  server:{middlewareMode:true,watch:null,ws:false}});
try{
  const {localEnvironments}=await server.ssrLoadModule("/src/field-arena/bridge.ts");
  const bridge=localEnvironments();
  for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
    try{
      if(line.length>10000)throw new Error("Request exceeds bridge limit");
      const request=JSON.parse(line);
      const response=request.op==="reset"?bridge.reset(request.configs):request.op==="step"?bridge.step(request.indexes):null;
      if(!response)throw new Error("Unsupported bridge operation");
      process.stdout.write(JSON.stringify(response)+"\n");
    }catch(error){process.stdout.write(JSON.stringify({error:error.message})+"\n");}
  }
}finally{await server.close();}
