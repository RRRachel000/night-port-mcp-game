import { DatabaseSync } from "node:sqlite";
import { EventEmitter } from "node:events";
import { z } from "zod";
import { SqlGameStore } from "../cloud/sql-store.js";
import { WindowCoordinator } from "./window-coordinator.js";
import type { WindowAction } from "./window-types.js";
import type { GameLogEntry } from "./types.js";

export const crews = { aster: "Aster", beidou: "北斗", yechen: "夜辰" } as const;
export type Seat = keyof typeof crews;
const seats = Object.keys(crews) as Seat[];
const order = z.string().regex(/^\d{1,2}$/);
export const move = z.object({
  actionId: z.string().uuid(), expectedStateVersion: z.number().int().positive(),
  action: z.discriminatedUnion("type", [
    z.object({type: z.literal("start")}),
    z.object({type: z.literal("choose_achievement"), achievementId: z.string().max(80)}),
    z.object({type: z.literal("vote_carryover"), approve: z.boolean()}),
    z.object({type: z.literal("take_turn"), marketPositions: z.array(z.number().int().min(1).max(18)).max(3),
      orderId: order.optional(), emergencyOrderId: order.optional()})
  ]),
  say: z.string().trim().max(120).default("")
});
export interface Frame {
  at: number; actor: string | null; kind: WindowAction["type"] | "lobby";
  logs: GameLogEntry[]; state: Record<string, unknown>; say: string; pass: boolean; highlight: boolean;
}

export class Voyage {
  readonly events = new EventEmitter();
  private readonly store: SqlGameStore;
  private readonly coordinator: WindowCoordinator;
  private readonly frames: Frame[];
  private readonly interviews: Record<string, string>;
  constructor(readonly db: DatabaseSync, readonly id: string) {
    db.exec(`PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS frames (version INTEGER PRIMARY KEY, frame TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS interviews (seat TEXT PRIMARY KEY, text TEXT NOT NULL);`);
    this.store = new SqlGameStore({exec(query,...params) {
      const statement = db.prepare(query);
      const rows = statement.columns().length ? statement.all(...params) : (statement.run(...params), []);
      return {toArray: () => rows};
    }});
    this.coordinator = new WindowCoordinator(this.store);
    this.frames = db.prepare("SELECT frame FROM frames ORDER BY version").all().map(row => JSON.parse(String(row.frame)));
    this.interviews = Object.fromEntries(db.prepare("SELECT seat,text FROM interviews").all().map(row=>[String(row.seat),String(row.text)]));
    if (this.frames.length && this.store.get(id).stateVersion !== this.frames.at(-1)!.state.stateVersion)
      throw new Error("对局与回放记录不一致，已停止。");
  }

  private atomic<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  private capture(actor: string | null, kind: Frame["kind"], say: string): Frame {
    const game = this.store.get(this.id);
    const {recentLog, summary, legalActions, ...state} = game.publicState({includeProfitEstimates:true});
    const logs = kind === "lobby" ? [] : game.fullLog().filter(entry => entry.stateVersion === game.stateVersion);
    const leader = (s: Record<string, unknown>) =>
      (s.players as {id:string; cash:number}[]).slice().sort((a,b)=>b.cash-a.cash)[0]?.id;
    const prev = this.frames.at(-1)?.state;
    const highlight = logs.some(e => ["round_started","game_finished","emergency_order_settled"].includes(e.type)
      || (e.type === "order_settled" && Number(e.data?.reward)>=22)
      || (e.type === "items_purchased" && (e.data?.inspectionCargoPositions as unknown[])?.length))
      || Boolean(prev && prev.currentPlayer && leader(prev)!==leader(state) && leader(state)===actor);
    const frame: Frame = {actor,kind,state,at:Date.now(),say,logs,highlight,pass:logs.some(e=>e.type==="player_passed")};
    this.db.prepare("INSERT INTO frames VALUES (?,?)").run(game.stateVersion,JSON.stringify(frame));
    return frame;
  }
  get initialized() { return this.frames.length > 0; }
  setup(seed?: number) {
    if (this.initialized) throw new Error("已有对局，请恢复原房间。");
    const keys = {} as Record<Seat,string>;
    const lobby = this.atomic(()=>{
      this.store.create({gameId:this.id,creatorId:"aster",creatorName:crews.aster,creatorType:"ai",
        ...(seed===undefined ? {} : {seed})});
      for(const id of seats.slice(1)) this.store.transaction(this.id,g=>g.joinPlayer({
        playerId:id,playerName:crews[id],controllerType:"ai",expectedStateVersion:g.stateVersion
      }));
      for(const playerId of seats) keys[playerId]=this.coordinator.bind(this.id,{
        playerId,threadId:playerId,hostId:"voyage",kind:"codex"
      }).key;
      return this.capture(null,"lobby","");
    });
    this.frames.push(lobby);
    return keys;
  }
  watch(after=0) {
    const end=this.frames.at(-1);
    return {frames:this.frames.slice(after),interviews:{...this.interviews},
      startedAt:this.frames[1]?.at??null,finishedAt:end?.state.phase==="finished"?end.at:null};
  }
  seat(key:string) {
    const mine=this.coordinator.myState(key);
    const lastMoves=this.frames.slice(-4).filter(f=>f.actor).map(f=>
      f.logs.map(e=>e.message).join(" ") + (f.say ? " 「"+f.say+"」" : ""));
    return {...mine,lastMoves} as Record<string,unknown>;
  }
  identify(key:string) { return this.coordinator.resolveConnection(key).route.playerId; }
  act(key:string, input: unknown) {
    const {actionId,expectedStateVersion,action,say} = move.parse(input);
    const actor=this.identify(key);
    const {result,frame}=this.atomic(()=>{
      const result=this.coordinator.submit(key,actionId,expectedStateVersion,action as WindowAction);
      const frame=result.replayed ? null : this.capture(actor,action.type,action.type==="choose_achievement" ? "" : say);
      return {result,frame};
    });
    if (frame) {this.frames.push(frame);this.events.emit("turn");}
    return {ok:true,stateVersion:result.stateVersion,replayed:!!result.replayed};
  }
  interview(key:string, text:string) {
    const id=this.identify(key);
    if (this.frames.at(-1)?.state.phase!=="finished") throw new Error("尚未收港");
    const message=z.string().trim().min(1).max(600).parse(text);
    this.db.prepare("INSERT INTO interviews VALUES(?,?) ON CONFLICT(seat) DO UPDATE SET text=excluded.text").run(id,message);
    this.interviews[id]=message;
    return {ok:true};
  }
}
