(() => {
"use strict";
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const achievements=new Map(Object.entries({empty_inventory:"空仓主义",five_distinct:"分散投资",four_same:"重仓玩家",three_orders_one_round:"周转大师",three_cross_round_items:"跨轮投资",precise_round_three:"精准采购",inspection_both_early_rounds:"特殊渠道",never_inspection:"规避查验",two_large_orders:"大宗贸易",three_small_orders:"小单高手"}));
const art=new Map(Object.entries({
 seafood:["海产","#7ad4ff","M20 12Q13 2 6 10L2 6V18L6 14Q13 22 20 12ZM15 10v1m-3-4q-4 5 0 10"],
 flowers:["鲜花","#ff9aa9","M12 14v8m0-3-5-3m5 2 5-3M12 5C6-2 3 7 7 8-1 12 8 17 10 12Q12 19 15 12C21 17 24 8 17 8 20 3 13 0 12 5ZM11 9h2"],
 tropical_fruit:["热带果","#ffc264","M10 8Q0 20 12 22Q24 20 14 8ZM12 8V2m0 6L7 3m5 5 5-5M8 11l8 8m0-8-8 8"],
 tea:["茶叶","#95df9c","M4 19Q6 5 21 3Q20 18 6 18ZM3 21 16 9m-7 7v-5m4 1h4"],
 spices:["香料","#ff865e","M5 21Q14 17 13 9Q16 5 20 9Q17 21 5 21ZM16 7Q15 2 20 2M5 6v6M2 9H8"],
 timber:["木料","#dbaa87","M3 12l13-9Q23 2 21 11L9 21Q1 22 3 12ZM3 12q8-1 6 9M6 15l1 3m4-5 7-5"]
}));
const symbol=(path,label,ink="currentColor")=>'<svg viewBox="0 0 24 24" fill="none" role="img" aria-label="'+esc(label)+'" stroke="'+ink+'" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><title>'+esc(label)+'</title><path d="'+path+'"/></svg>';
const icon=id=>{const a=art.get(id);return a?symbol(a[2],a[0],a[1]):"—"};
const badges=["M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z","M2 6l5 4 4-1 2 5 6 1 2-6-6-1-2 6M2 6V5m5 5v1m12 4v1M10 21H3m4-3v4","M16 3A10 10 0 1 0 21 17 10 10 0 0 1 16 3ZM6 9v6M3 12h6"];
const colors=["#76e1c7","#ffbd7c","#b0adff"];
const frames=[],offline=!!window.__VOYAGE__;
let interviews={},index=0,playing=false,follow=false,online=true,timer,startTime,finishTime;
const last=()=>frames.length-1;
const over=()=>frames.at(-1)?.state.phase==="finished";
const seat=id=>frames[0]?.state.players.find(p=>p.id===id);
const name=id=>esc(seat(id)?.name||id);
const color=id=>colors[frames[0]?.state.players.findIndex(p=>p.id===id)]||colors[0];
function chapter(f,i){
 const prev=frames[i-1]?.state;
 const positions=f.logs.find(l=>l.type==="items_purchased")?.data?.positions||[];
 const items=positions.map(p=>prev?.market.find(x=>x.position===p)).filter(x=>x&&!x.inspectionCargo);
 if(items.length===3&&items.every(x=>x.commodityId===items[0].commodityId)&&!f.state.market.some(x=>x.commodityId===items[0].commodityId&&!x.inspectionCargo))
   return "包下全部"+items[0].commodityName;
 if(f.logs.some(l=>l.type==="carryover_rejected"))return "结转被否决";
 if(f.logs.some(l=>l.type==="emergency_order_settled"))return "一手交两单";
 if(f.state.phase==="finished")return "终局结算";
 if(f.logs.some(l=>l.type==="round_started"))return "第 "+f.state.round+" 轮开市";
 if(f.logs.some(l=>l.type==="items_purchased"&&l.data?.inspectionCargoPositions?.length))return f.state.round===3?"紧急核销券":"抢到下轮先手";
 const order=f.logs.find(l=>l.type==="order_settled")?.data;
 if(order&&prev?.orders.some(o=>o.id===order.orderId&&o.carriedOver))return "结转单 #"+order.orderId+" 兑现";
 if(f.highlight)return order?"交单 #"+order.orderId:"现金反超";
 return "";
}
function addFrame(f){
 const i=frames.length;
 const title=chapter(f,i);
 if(title){
  f.highlight=true;
  $("chapters").add(new Option("第 "+i+" 步 · "+title,String(i)));
 }
 frames.push(f);
}
const elapsed=(a,b)=>{if(b==null)return "—";const s=Math.max(0,Math.floor((b-a)/1000));return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")};
function describe(f,i){
 const a=f.actor?name(f.actor)+" ":"";
 const text={lobby:"三家商会入席，等候开船",start:"开启航次，准备选择成就",choose_achievement:"锁定隐藏成就"}[f.kind];
 const lines=text?[text]:[];
 const old=frames[i-1]?.state;
 for(const log of f.logs){
   const d=log.data||{};
   switch(log.type){
   case "items_purchased":{
     const labels=d.positions.map(p=>{const item=old?.market.find(x=>x.position===p);return item?.inspectionCargo?"查验货":item?.commodityName||"货物"});
     lines.unshift("购入"+esc(labels.join("、"))+" −"+esc(d.totalCost));break;
   }
   case "order_settled":case "emergency_order_settled":lines.push((d.emergency?"紧急交单":"交单")+" #"+esc(d.orderId)+" +"+esc(d.reward));break;
   case "player_passed":lines.push("停手");break;
   case "carryover_vote":lines.push(d.approve?"同意结转":"要求继续本轮");break;
   case "carryover_vote_opened":lines.push("开始结转表决");break;
   case "pass_refill":lines.push("补货 "+esc(d.emptySlots)+" 格");break;
   case "market_sold_out":lines.push("市场售空，重新补满");break;
   case "round_started":lines.push("第 "+esc(d.round)+" 轮开市");break;
   case "game_finished":lines.push("本航次结束");break;
   }
 }
 return a+lines.join(" · ");
}
function clock(){
 if(!frames.length)return;
 const text=!online?"重连中":follow?"实时观战":playing?"正在回放":index===last()&&over()?"已收港":"已暂停";
 $("signal").textContent=text;
 $("signal").className=follow&&online?"":"amber";
 $("clock").textContent=startTime?elapsed(startTime,follow?Date.now():frames[index].at)+(finishTime?" / "+elapsed(startTime,finishTime):""):"等待开局";
}
function feed(){
 const filter=$("filter").getAttribute("aria-pressed")==="true";
 const out=[];
 for(let i=index;i>=0;i--){
  const f=frames[i];
  if(filter&&!f.highlight)continue;
  out.push('<button class="item '+(i===index?"current":"")+'" data-step="'+i+'"><span class="line"><small>'+(f.highlight?'<span class="star">★ </span>':"")+ (f.state.round?"第 "+Number(f.state.round)+" 轮":"准备")+' · '+String(i).padStart(2,'0')+'</small><small>'+elapsed(startTime||frames[0].at,f.at)+'</small></span><b>'+describe(f,i)+'</b>'+(f.say?'<p>“'+esc(f.say)+'”</p>':"")+'</button>');
 }
 $("feed").innerHTML=out.join("")||'<div class="blank">还没有精彩时刻</div>';
 $("feed").scrollTop=0;
}
function panel(){
 const f=frames[index];if(!f)return;
 const s=f.state,ended=s.phase==="finished";
 $("moment").innerHTML='<span class="round">'+(ended?"结算":s.round?"第 "+Number(s.round)+" / 3 轮":"开港准备")+'</span><div class="now"><strong>'+describe(f,index)+'</strong>'+(f.say?'<p>“'+esc(f.say)+'”</p>':"")+'</div><span class="turn">'+(ended?"航次结束":s.currentPlayer?"下一手　"+name(s.currentPlayer):s.phase==="carryover_vote"?"结转表决":s.phase==="lobby"?"等待开局":"选择成就")+'</span>';
 const players=ended?s.finalResults.map(r=>s.players.find(p=>p.id===r.playerId)):s.players;
 $("players").innerHTML=players.map(p=>{
  const r=ended&&s.finalResults.find(x=>x.playerId===p.id);
  const k=colors.indexOf(color(p.id));
  const stock=Object.entries(p.inventoryCounts).filter(([,n])=>n>0).map(([id,n])=>'<span>'+icon(id)+Number(n)+'</span>').join("");
  const info=r?esc(achievements.get(r.achievementId))+" +"+Number(r.achievementBonus):p.hasNextRoundPriority?"下轮先手":p.hasEmergencyCoupon&&!p.emergencyCouponUsed?"紧急券":s.round===3?"余 "+Number(p.roundActionsRemaining)+" 手":"";
  return '<article class="seat '+((!ended&&p.id===s.currentPlayer)||r?.rank===1?"active":"")+'" style="--seat:'+color(p.id)+'"><div class="money"><div class="identity"><span class="badge">'+symbol(badges[k],p.name)+'</span><h3>'+(r?"#"+Number(r.rank)+" ":"")+esc(p.name)+'</h3></div><div class="cash">'+Number(r?r.finalScore:p.cash)+' <small>'+(r?"分":"币")+'</small></div></div><div class="meta"><span>交单 <b>'+p.completedOrderIds.length+'</b></span><span>'+(r?'现金 <b>'+Number(p.cash):'库存 <b>'+p.inventory.length)+'</b></span><span class="extra">'+info+'</span></div><div class="stock">'+(stock||'<small>空仓</small>')+'</div></article>';
 }).join("");
 $("interviews").hidden=!ended||(offline&&!Object.keys(interviews).length);
 if(ended)$("interviews").innerHTML='<div class="heading"><h2>赛后采访</h2><small>总分 = 现金 − 30 + 成就奖励</small></div><div id="interviewList">'+players.map(p=>'<div><b style="color:'+color(p.id)+'">'+esc(p.name)+'</b><p>'+esc(interviews[p.id]||"等待发言…")+'</p></div>').join("")+'</div>';
 $("prices").innerHTML=s.round?'<span>冷链 '+Number(s.prices.cold_chain)+' 币</span><span>常温 '+Number(s.prices.ambient)+' 币</span>':"";
 $("events").textContent=s.events.map(e=>e.name+" "+e.description).join("　·　");
 $("market").innerHTML=s.market.map(x=>'<div class="slot '+(x.inspectionCargo?"check":x.occupied?"":"empty")+'"><span class="pos">'+String(Number(x.position)).padStart(2,"0")+'</span>'+(x.occupied?icon(x.commodityId)+esc(x.commodityName):"—")+(x.inspectionCargo?'<span class="flag" title="不进入库存，获得下轮先手或末轮紧急券">查验</span>':"")+'</div>').join("")||'<div class="blank">三席选定成就后，货轮将带来 18 格货物。</div>';
 $("count").textContent="待交 "+s.orders.filter(o=>!o.completed).length+" / "+s.orders.length;
 $("orders").innerHTML=s.orders.map(o=>'<div class="trade '+(o.completed?"done":"")+'"><small>#'+esc(o.id)+(o.carriedOver?" ↻":"")+'</small><div class="goods">'+o.requirements.map(q=>icon(q.commodityId)).join("")+'</div><span class="price">'+(o.completed?"✓ "+name(o.completedBy):"+"+Number(o.reward)+" 币")+'</span></div>').join("")||'<div class="blank">本轮委托尚未公布</div>';
 feed();controls();
}
function controls(){
 clock();
 $("seek").max=Math.max(last(),0);$("seek").value=index;
 $("counter").textContent=index+" / "+Math.max(0,last())+" 步";
 $("marks").innerHTML=frames.map((f,i)=>f.highlight&&last()?'<i style="left:'+100*i/last()+'%"></i>':"").join("");
 $("live").textContent=over()?"跳至结算":"回到直播";
 $("first").disabled=$("prev").disabled=index===0;
 $("next").disabled=index>=last();
 $("play").textContent=playing||follow?"Ⅱ":"▶";
 $("play").setAttribute("aria-label",playing||follow?"暂停":"播放");
}
function go(n,mode="pause"){
 if(!frames.length)return;
 clearTimeout(timer);
 index=Math.min(last(),Math.max(0,n));
 follow=mode!=="pause"&&index===last()&&!over();
 playing=mode==="play"&&index<last();
 panel();
 if(playing)timer=setTimeout(()=>{
  let n=index+1;
  while($("skip").checked&&n<last()&&frames[n].pass&&!frames[n].highlight)n++;
  go(n,"play");
 },(frames[index].highlight?5200:frames[index].kind==="take_turn"?3800:2100)/Number($("speed").value));
}
$("first").onclick=()=>go(0);
$("chapters").onchange=e=>{if(e.target.value!==""){go(Number(e.target.value));e.target.value="";window.scrollTo(0,0)}};
$("prev").onclick=()=>go(index-1);
$("next").onclick=()=>go(index+1);
$("seek").oninput=e=>go(Number(e.target.value));
$("play").onclick=()=>playing||follow?go(index):go(index===last()&&over()?0:index,"play");
$("speed").onchange=()=>{if(playing)go(index,"play")};
$("live").onclick=()=>go(last(),"live");
$("filter").onclick=()=>{$("filter").setAttribute("aria-pressed",String($("filter").getAttribute("aria-pressed")!=="true"));feed()};
$("feed").onclick=e=>{const item=e.target.closest("[data-step]");if(item)go(Number(item.dataset.step))};
document.addEventListener("keydown",e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches("input,select,textarea")||e.code==="Space"&&e.target.matches("button"))return;
 const target={Space:"play",ArrowLeft:"prev",ArrowRight:"next"}[e.code];
 if(target){e.preventDefault();$(target).click()}
});
async function sync(){
 try{
  const first=!frames.length;
  let data=window.__VOYAGE__;
  if(!offline){const r=await fetch("/api/watch?after="+frames.length,{cache:"no-store"});if(!r.ok)throw Error();data=await r.json()}
  data.frames.forEach(addFrame);
  const changed=JSON.stringify(interviews)!==JSON.stringify(data.interviews||{});
  interviews=data.interviews||{};startTime=data.startedAt;finishTime=data.finishedAt;online=true;
  if(first){if(over()||offline)go(0,"play");else go(last(),"live")}
  else if(follow&&data.frames.length)go(last(),"live");
  else if(changed&&frames[index]?.state.phase==="finished")panel();
  else controls();
 }catch{
  online=false;clock();
  if(!frames.length)$("moment").textContent=offline?"回放数据不可用":"正在重新连接港口…";
 }
 if(!offline&&(!over()||Object.keys(interviews).length<3))setTimeout(sync,over()?3500:1000);
}
sync();
})();
