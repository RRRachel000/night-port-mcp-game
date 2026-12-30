(() => {
"use strict";
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// The referee inlines this file into offline replays. Keep the dictionary local.
let english = new URLSearchParams(location.search).get("lang") === "en";
const t = (zh, en) => english ? en : zh;
const cargoNames = new Map(Object.entries({
  seafood: "Seafood", flowers: "Flowers", tropical_fruit: "Tropical fruit",
  tea: "Tea", spices: "Spices", timber: "Timber"
}));
const eventNames = new Map(Object.entries({
  cold_storage_tension: "Cold storage crunch", cold_chain_subsidy: "Cold chain subsidy",
  refrigerated_arrival: "Refrigerated shipment", cold_chain_export_rush: "Export rush",
  ambient_road_congestion: "Road congestion", ambient_bulk_arrival: "Dry cargo arrival",
  ambient_shortage: "Dry cargo shortage", ambient_clearance: "Dry cargo clearance",
  route_adjustment: "Route change", harbor_storm: "Harbor storm",
  night_clearance: "Night sailing clearance", late_freighter: "Last freighter"
}));
const achievementNames = new Map(Object.entries({
  empty_inventory: ["空仓主义", "Empty hold"], five_distinct: ["分散投资", "Diversified portfolio"],
  four_same: ["重仓玩家", "Corner the market"], three_orders_one_round: ["周转大师", "Fast turnover"],
  three_cross_round_items: ["跨轮投资", "Long-term investment"], precise_round_three: ["精准采购", "Just in time"],
  inspection_both_early_rounds: ["特殊渠道", "Special channels"], never_inspection: ["规避查验", "Clear of customs"],
  two_large_orders: ["大宗贸易", "Bulk trader"], three_small_orders: ["小单高手", "Small orders"]
}));

function cargoName(id, name) {
  return english ? cargoNames.get(id) ?? name : name;
}

function eventText(event) {
  if (!english || !eventNames.has(event.id)) return [event.name, event.description];
  const delta = (label, n) => n ? `${label} ${n > 0 ? "+" : ""}${n}` : "";
  const effect = [delta("Cold chain", event.coldChainDelta), delta("Dry cargo", event.ambientDelta)]
    .filter(Boolean).join(" · ");
  return [eventNames.get(event.id), effect];
}

const crewNames=new Map([["北斗","Beidou"],["夜辰","Yechen"]]);
const crew=p=>english ? (crewNames.get(p.name)??p.name) : p.name;
const coins=n=>Number(n)+t(" 币",Number(n)===1?" coin":" coins");
const roundLabel=n=>t("第 "+Number(n)+" 轮","Round "+Number(n));
const art=new Map(Object.entries({
 seafood:["海产","#7ad4ff","M20 12Q13 2 6 10L2 6V18L6 14Q13 22 20 12ZM15 10v1m-3-4q-4 5 0 10"],
 flowers:["鲜花","#ff9aa9","M12 14v8m0-3-5-3m5 2 5-3M12 5C6-2 3 7 7 8-1 12 8 17 10 12Q12 19 15 12C21 17 24 8 17 8 20 3 13 0 12 5ZM11 9h2"],
 tropical_fruit:["热带果","#ffc264","M10 8Q0 20 12 22Q24 20 14 8ZM12 8V2m0 6L7 3m5 5 5-5M8 11l8 8m0-8-8 8"],
 tea:["茶叶","#95df9c","M4 19Q6 5 21 3Q20 18 6 18ZM3 21 16 9m-7 7v-5m4 1h4"],
 spices:["香料","#ff865e","M5 21Q14 17 13 9Q16 5 20 9Q17 21 5 21ZM16 7Q15 2 20 2M5 6v6M2 9H8"],
 timber:["木料","#dbaa87","M3 12l13-9Q23 2 21 11L9 21Q1 22 3 12ZM3 12q8-1 6 9M6 15l1 3m4-5 7-5"]
}));
const symbol=(path,label,ink="currentColor")=>'<svg viewBox="0 0 24 24" fill="none" role="img" aria-label="'+esc(label)+'" stroke="'+ink+'" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><title>'+esc(label)+'</title><path d="'+path+'"/></svg>';
const icon=id=>{const a=art.get(id);return a?symbol(a[2],cargoName(id,a[0]),a[1]):"—"};
const badges=["M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z","M2 6l5 4 4-1 2 5 6 1 2-6-6-1-2 6M2 6V5m5 5v1m12 4v1M10 21H3m4-3v4","M16 3A10 10 0 1 0 21 17 10 10 0 0 1 16 3ZM6 9v6M3 12h6"];
const colors=["#76e1c7","#ffbd7c","#b0adff"];
const frames=[],offline=!!window.__VOYAGE__;
let interviews={},index=0,playing=false,follow=false,online=true,timer,startTime,finishTime;
const last=()=>frames.length-1;
const over=()=>frames.at(-1)?.state.phase==="finished";
const seat=id=>frames[0]?.state.players.find(p=>p.id===id);
const name=id=>esc(seat(id)?crew(seat(id)):id);
const color=id=>colors[frames[0]?.state.players.findIndex(p=>p.id===id)]||colors[0];
function chapter(f,i){
 const prev=frames[i-1]?.state;
 const positions=f.logs.find(l=>l.type==="items_purchased")?.data?.positions||[];
 const items=positions.map(p=>prev?.market.find(x=>x.position===p)).filter(x=>x&&!x.inspectionCargo);
 if(items.length===3&&items.every(x=>x.commodityId===items[0].commodityId)&&!f.state.market.some(x=>x.commodityId===items[0].commodityId&&!x.inspectionCargo))
   return t("包下全部","Bought all ")+cargoName(items[0].commodityId,items[0].commodityName);
 if(f.logs.some(l=>l.type==="carryover_rejected"))return t("结转被否决","Carryover rejected");
 if(f.logs.some(l=>l.type==="emergency_order_settled"))return t("一手交两单","Two contracts in one turn");
 if(f.state.phase==="finished")return t("终局结算","Final results");
 if(f.logs.some(l=>l.type==="round_started"))return roundLabel(f.state.round)+t("开市"," opens");
 if(f.logs.some(l=>l.type==="items_purchased"&&l.data?.inspectionCargoPositions?.length))
   return f.state.round===3?t("紧急核销券","Emergency voucher"):t("抢到下轮先手","First pick next round");
 const order=f.logs.find(l=>l.type==="order_settled")?.data;
 if(order&&prev?.orders.some(o=>o.id===order.orderId&&o.carriedOver))
   return t("结转单 #"+order.orderId+" 兑现","Fulfilled carried contract #"+order.orderId);
 if(f.highlight)return order?t("交单 #","Contract #")+order.orderId:t("现金反超","New cash leader");
 return "";
}
function addChapter(f,i) {
 const title=chapter(f,i);
 if(title) $("chapters").add(new Option(t("第 "+i+" 步","Move "+i)+" · "+title,String(i)));
 return Boolean(title);
}
function addFrame(f){
 const highlight=addChapter(f,frames.length);
 frames.push({...f,highlight});
}
const elapsed=(a,b)=>{if(b==null)return "—";const s=Math.max(0,Math.floor((b-a)/1000));return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")};
function describe(f,i){
 const a=f.actor?name(f.actor)+" ":"";
 const text={
   lobby:t("三家商会入席，等候开船","Three merchants at the dock, ready to sail"),
   start:t("开启航次，准备选择成就","starts the voyage. Choose your achievements."),
   choose_achievement:t("锁定隐藏成就","locks in a hidden achievement")
 }[f.kind];
 const lines=text?[text]:[];
 const old=frames[i-1]?.state;
 for(const log of f.logs){
   const d=log.data||{};
   switch(log.type){
   case "items_purchased":{
     const labels=d.positions.map(p=>{
       const item=old?.market.find(x=>x.position===p);
       if(item?.inspectionCargo) return t("查验货","Inspection cargo");
       return cargoName(item?.commodityId,item?.commodityName) || t("货物","Cargo");
     });
     lines.unshift(t("购入","buys ")+esc(labels.join(t("、",", ")))+" −"+esc(d.totalCost));break;
   }
   case "order_settled":case "emergency_order_settled":
     lines.push((d.emergency?t("紧急交单","uses voucher for contract"):t("交单","fulfills contract"))+" #"+esc(d.orderId)+" +"+esc(d.reward));break;
   case "player_passed":lines.push(t("停手","passes"));break;
   case "carryover_vote":lines.push(d.approve?t("同意结转","votes to carry over"):t("要求继续本轮","votes to keep trading"));break;
   case "carryover_vote_opened":lines.push(t("开始结转表决","Carryover vote opens"));break;
   case "carryover_rejected":lines.push(t("结转被否决","Carryover rejected"));break;
   case "pass_refill":lines.push(t("补货 "+esc(d.emptySlots)+" 格","Restocked "+esc(d.emptySlots)+" slots"));break;
   case "market_sold_out":lines.push(t("市场售空，重新补满","Market sold out and restocked"));break;
   case "round_started":lines.push(roundLabel(log.round)+t("开市"," opens"));break;
   case "game_finished":lines.push(t("本航次结束","Voyage complete"));break;
   }
 }
 return a+lines.join(" · ");
}
function clock(){
 if(!frames.length)return;
 const text=!online?t("重连中","Reconnecting"):follow?t("实时观战","Live"):playing?t("正在回放","Replaying")
   :index===last()&&over()?t("已收港","Finished"):t("已暂停","Paused");
 $("signal").textContent=text;
 $("signal").className=follow&&online?"":"amber";
 $("clock").textContent=startTime?elapsed(startTime,follow?Date.now():frames[index].at)+(finishTime?" / "+elapsed(startTime,finishTime):""):t("等待开局","Waiting to start");
}
function feed(){
 const filter=$("filter").getAttribute("aria-pressed")==="true";
 const out=[];
 for(let i=index;i>=0;i--){
  const f=frames[i];
  if(filter&&!f.highlight)continue;
  out.push('<button class="item '+(i===index?"current":"")+'" data-step="'+i+'"><span class="line"><small>'+(f.highlight?'<span class="star">★ </span>':"")+ (f.state.round?roundLabel(f.state.round):t("准备","Setup"))+' · '+String(i).padStart(2,'0')+'</small><small>'+elapsed(startTime||frames[0].at,f.at)+'</small></span><b>'+describe(f,i)+'</b>'+(f.say?'<p>“'+esc(f.say)+'”</p>':"")+'</button>');
 }
 $("feed").innerHTML=out.join("")||'<div class="blank">'+t("还没有精彩时刻","No highlights yet")+'</div>';
 $("feed").scrollTop=0;
}
function panel(){
 const f=frames[index];if(!f)return;
 const s=f.state,ended=s.phase==="finished";
 const round=ended?t("结算","Results"):s.round?t("第 "+Number(s.round)+" / 3 轮",roundLabel(s.round)+" / 3"):t("开港准备","Setup");
 const turn=ended?t("航次结束","Voyage complete"):s.currentPlayer?t("下一手　","Next · ")+name(s.currentPlayer)
   :s.phase==="carryover_vote"?t("结转表决","Carryover vote"):s.phase==="lobby"?t("等待开局","Waiting to start"):t("选择成就","Choose achievements");
 $("moment").innerHTML='<span class="round">'+round+'</span><div class="now"><strong>'+describe(f,index)+'</strong>'+
   (f.say?'<p>“'+esc(f.say)+'”</p>':"")+'</div><span class="turn">'+turn+'</span>';
 const players=ended?s.finalResults.map(r=>s.players.find(p=>p.id===r.playerId)):s.players;
 $("players").innerHTML=players.map(p=>{
  const r=ended&&s.finalResults.find(x=>x.playerId===p.id);
  const k=colors.indexOf(color(p.id));
  const stock=Object.entries(p.inventoryCounts).filter(([,n])=>n>0)
    .map(([id,n])=>'<span>'+icon(id)+Number(n)+'</span>').join("");
  const achievement=r&&achievementNames.get(r.achievementId);
  const info=r?esc(achievement?t(...achievement):r.achievementId)+" +"+Number(r.achievementBonus)
    :p.hasNextRoundPriority?t("下轮先手","First pick next round")
    :p.hasEmergencyCoupon&&!p.emergencyCouponUsed?t("紧急券","Emergency voucher")
    :s.round===3?t("余 "+Number(p.roundActionsRemaining)+" 手","Turns left "+Number(p.roundActionsRemaining)):"";
  return '<article class="seat '+((!ended&&p.id===s.currentPlayer)||r?.rank===1?"active":"")+'" style="--seat:'+color(p.id)+'">'+
    '<div class="money"><div class="identity"><span class="badge">'+symbol(badges[k],crew(p))+'</span><h3>'+
    (r?"#"+Number(r.rank)+" ":"")+name(p.id)+'</h3></div><div class="cash">'+Number(r?r.finalScore:p.cash)+
    ' <small>'+(r?t("分","pts"):t("币","coins"))+'</small></div></div><div class="meta"><span>'+t("交单","Fulfilled")+
    ' <b>'+p.completedOrderIds.length+'</b></span><span>'+(r?t("现金","Cash")+' <b>'+Number(p.cash):t("库存","Cargo")+' <b>'+p.inventory.length)+
    '</b></span><span class="extra">'+info+'</span></div><div class="stock">'+(stock||'<small>'+t("空仓","No cargo")+'</small>')+'</div></article>';
 }).join("");
 const showInterviews=ended&&(!offline||Object.keys(interviews).length>0);
 $("interviews").hidden=!showInterviews;
 $("interviews").innerHTML=showInterviews?
   '<div class="heading"><h2>'+t("赛后采访","Post-game interviews")+'</h2><small>'+
   t("总分 = 现金 − 30 + 成就奖励","Score = cash − 30 + achievement bonus")+'</small></div><div id="interviewList">'+
   players.map(p=>'<div><b style="color:'+color(p.id)+'">'+name(p.id)+'</b><p>'+
    esc(interviews[p.id]||t("等待发言…","Waiting for a comment…"))+'</p></div>').join("")+'</div>':"";
 $("prices").innerHTML=s.round?'<span>'+t("冷链 ","Cold chain ")+coins(s.prices.cold_chain)+
   '</span><span>'+t("常温 ","Dry cargo ")+coins(s.prices.ambient)+'</span>':"";
 $("events").textContent=s.events.map(e=>eventText(e).join(" ")).join("　·　");
 const hint=t("不进入库存，获得下轮先手或末轮紧急券","No cargo. Gain priority next round or a voucher in round 3.");
 $("market").innerHTML=s.market.map(x=>'<div class="slot '+(x.inspectionCargo?"check":x.occupied?"":"empty")+
   '"><span class="pos">'+String(Number(x.position)).padStart(2,"0")+'</span>'+
   (x.occupied?icon(x.commodityId)+esc(cargoName(x.commodityId,x.commodityName)):"—")+
   (x.inspectionCargo?'<span class="flag" title="'+hint+'">'+t("查验","Customs")+'</span>':"")+'</div>').join("")||
   '<div class="blank">'+t("三席选定成就后，货轮将带来 18 格货物。","The 18 market slots open after all three merchants choose an achievement.")+'</div>';
 $("count").textContent=t("待交 ","Open ")+s.orders.filter(o=>!o.completed).length+" / "+s.orders.length;
 $("orders").innerHTML=s.orders.map(o=>'<div class="trade '+(o.completed?"done":"")+'"><small>#'+esc(o.id)+
   (o.carriedOver?" ↻":"")+'</small><div class="goods">'+o.requirements.map(q=>icon(q.commodityId)).join("")+
   '</div><span class="price">'+(o.completed?"✓ "+name(o.completedBy):"+"+coins(o.reward))+'</span></div>').join("")||
   '<div class="blank">'+t("本轮委托尚未公布","Contracts will appear when trading opens.")+'</div>';
 feed();controls();
}
function controls(){
 clock();
 $("seek").max=Math.max(last(),0);$("seek").value=index;
 $("counter").textContent=index+" / "+Math.max(0,last())+t(" 步"," moves");
 $("marks").innerHTML=frames.map((f,i)=>f.highlight&&last()?'<i style="left:'+100*i/last()+'%"></i>':"").join("");
 $("live").textContent=over()?t("跳至结算","Final results"):t("回到直播","Go live");
 $("first").disabled=$("prev").disabled=index===0;
 $("next").disabled=index>=last();
 $("play").textContent=playing||follow?"Ⅱ":"▶";
 $("play").setAttribute("aria-label",playing||follow?t("暂停","Pause"):t("播放","Play"));
}
function renderLanguage(){
 document.documentElement.lang=t("zh-CN","en");
 document.title=t("不夜港 · 最后一班船 | 观战台","Night Port · The Last Ship | Spectator");
 $("language").textContent=t("English","中文");
 $("language").lang=t("en","zh-CN");
 $("language").setAttribute("aria-label",t("Switch to English","切换为中文"));
 for(const el of document.querySelectorAll("[data-en]")){
   el.dataset.zh??=el.textContent;
   el.textContent=t(el.dataset.zh,el.dataset.en);
 }
 for(const [id,zh,en] of [
   ["players","三家商会","Trading houses"],["seek","选择回放位置","Replay position"],
   ["chapters","跳到精彩时刻","Jump to highlight"],["speed","回放倍速","Playback speed"],
   ["first","回到开场","Back to start"],["prev","上一手","Previous move"],
   ["next","下一手","Next move"],["play","播放","Play"]
 ]) $(id).setAttribute("aria-label",t(zh,en));
 $("first").title=t("回到开场","Back to start");
 $("prev").title=t("上一手 (←)","Previous move (←)");
 $("next").title=t("下一手 (→)","Next move (→)");
 $("play").title=t("播放或暂停 (空格)","Play or pause (Space)");
 $("chapters").options.length=1;
 frames.forEach(addChapter);
 if(frames.length) panel();
 else if(!online) showError();
}
function showError(){
 $("moment").textContent=offline?t("回放数据不可用","Replay unavailable"):t("正在重新连接港口…","Reconnecting to the harbor…");
}
$("language").onclick=()=>{
 const scroll=$("feed").scrollTop;
 english=!english;
 renderLanguage();
 $("feed").scrollTop=scroll;
};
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
  if(!frames.length)showError();
 }
 if(!offline&&(!over()||Object.keys(interviews).length<3))setTimeout(sync,over()?3500:1000);
}
renderLanguage();
sync();
})();
