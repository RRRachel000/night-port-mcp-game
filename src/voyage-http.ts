import {createServer, type ServerResponse} from "node:http";
import {readFileSync} from "node:fs";
import {GameRuleError} from "./engine.js";
import type {Voyage} from "./voyage.js";

const asset=(name:string)=>readFileSync(new URL("../public/voyage."+name,import.meta.url),"utf8");
export function offlineReplay(data: ReturnType<Voyage["watch"]>) {
  const encoded=JSON.stringify(data).replaceAll("<","\\u003c");
  return asset("html")
    .replace(/<link rel="stylesheet" href="\/voyage\.css"\s*\/?>/,()=>"<style>"+asset("css")+"</style>")
    .replace('<script src="/voyage.js"></script>',()=>"<script>window.__VOYAGE__="+encoded+";<"+"/script><script>"+asset("js")+"</script>");
}

function json(res:ServerResponse,status:number,body:unknown){
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"}).end(JSON.stringify(body));
}

function waitForSeat(v:Voyage,key:string,res:ServerResponse) {
  // Keep the whole check and listener registration synchronous. No lost turn at the boundary.
  function clear(){
    clearTimeout(timer);
    v.events.off("turn",check);
  }
  function check(){
    const mine=v.seat(key);
    if(mine.task||mine.paused||(mine.publicState as {phase:string}).phase==="finished"){
      clear();
      json(res,200,mine);
    }
  }
  const timer=setTimeout(()=>{clear(); res.writeHead(204).end();},20000);
  res.once("close",clear);
  v.events.on("turn",check);
  check();
}

export function createVoyageServer(v:Voyage) {
  const server=createServer(async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try{
      const address=server.address();
      if(!address || typeof address==="string" || req.headers.host!=="127.0.0.1:"+address.port ||
        (req.headers.origin && req.headers.origin!=="http://"+req.headers.host))
        return json(res,403,{error:"仅限本机同源访问"});
      const url=new URL(req.url??"/","http://127.0.0.1");
      const path=url.pathname, get=req.method==="GET";
      if(get && ["/","/voyage.html","/voyage.css","/voyage.js"].includes(path)){
        const ext=path==="/"?"html":path.split(".")[1]!;
        const type=ext==="js"?"application/javascript":"text/"+ext;
        return res.writeHead(200,{"Content-Type":type+"; charset=utf-8"}).end(asset(ext));
      }
      if(get && path==="/favicon.ico") return res.writeHead(204).end();
      if(get && path==="/api/watch") {
        const offset=Number(url.searchParams.get("after")??0);
        if(!Number.isSafeInteger(offset)||offset<0) return json(res,400,{error:"帧号无效"});
        return json(res,200,v.watch(offset));
      }
      if(!["/api/seat","/api/act","/api/interview"].includes(path)) return json(res,404,{error:"找不到页面"});
      const key=req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
      if(!key) return json(res,401,{error:"请使用本人席位"});
      v.identify(key);
      if(get && path==="/api/seat"){
        if(url.searchParams.get("wait")==="1") return waitForSeat(v,key,res);
        return json(res,200,v.seat(key));
      }
      if(req.method!=="POST" || path==="/api/seat") return json(res,405,{error:"方法不支持"});
      let raw="";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw+=chunk;
        if(raw.length>4096) return json(res,413,{error:"内容太长"});
      }
      const body=JSON.parse(raw);
      if(path==="/api/act") return json(res,200,v.act(key,body));
      if(!v.watch(0).finishedAt) return json(res,409,{error:"酒会尚未开始"});
      return json(res,200,v.interview(key,body.text));
    }catch(e){
      if(res.headersSent) return;
      if(e instanceof GameRuleError)
        return json(res,e.code==="CONNECTION_REVOKED"?401:409,{error:e.message});
      if(e instanceof SyntaxError || (e instanceof Error && e.name==="ZodError"))
        return json(res,400,{error:"请检查动作、发言内容或长度"});
      console.error("Request failure", e instanceof Error ? e.name : "unknown");
      return json(res,500,{error:"本机裁判暂时不可用"});
    }
  });
  return server;
}
