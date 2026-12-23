import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {join,resolve} from "node:path";
import {crews,Voyage,type Seat} from "../src/voyage.js";
import {createVoyageServer,offlineReplay} from "../src/voyage-http.js";

const [id, arg="3298", output]=process.argv.slice(2);
if(!id || !/^[a-z0-9_-]{1,80}$/.test(id))
  throw new Error("用法：pnpm voyage <房间名> [端口号]，或 pnpm voyage <房间名> export <回放.html>");
const root=resolve(".local","voyages",id);
const dbPath=join(root,"match.sqlite");
if(arg==="export"){
  if(!output) throw new Error("请给出回放文件名");
  const meta=JSON.parse(readFileSync(join(root,"watch.json"),"utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(meta.base)) throw new Error("本机房间地址错误");
  const response=await fetch(meta.base+"/api/watch",{redirect:"error"});
  const data=await response.json() as ReturnType<Voyage["watch"]>;
  if(data.frames[0]?.state.gameId!==id || !data.finishedAt) throw new Error("对局尚未完成或房间不匹配");
  writeFileSync(output,offlineReplay(data),{flag:"wx"});
  console.log("已生成独立回放",output);
} else {
  const port=Number(arg);
  if(!Number.isInteger(port)||port<1||port>65535) throw new Error("端口无效");
  mkdirSync(root,{recursive:true,mode:0o700});
  const db=new DatabaseSync(dbPath);
  db.exec("PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT;");
  const v=new Voyage(db,id);
  const server=createVoyageServer(v);
  server.listen(port,"127.0.0.1",()=>{
    const base="http://127.0.0.1:"+port;
    const keys=v.initialized ? null : v.setup();
    for(const seat of Object.keys(crews) as Seat[]){
      const file=join(root,seat+".json");
      const key=keys ? keys[seat] : JSON.parse(readFileSync(file,"utf8")).key;
      if(v.identify(key)!==seat) throw new Error("席位配置不匹配");
      writeFileSync(file,JSON.stringify({base,key}),{mode:0o600});
    }
    writeFileSync(join(root,"watch.json"),JSON.stringify({base}));
    console.log("不夜港 · "+id+"   "+base+"/");
  });
  function close(){server.close(()=>db.close());server.closeAllConnections();}
  process.once("SIGINT",close);
  process.once("SIGTERM",close);
}
