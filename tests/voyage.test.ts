import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import type { AchievementConfig } from "../src/types.js";
import { Voyage } from "../src/voyage.js";
import { createVoyageServer, offlineReplay } from "../src/voyage-http.js";

function fixture(t: TestContext) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const game = new Voyage(db, "test-voyage");
  const keys = game.setup(145);
  return { game, keys, reload: () => new Voyage(db, game.id) };
}

interface Task { actionId: string; expectedStateVersion: number; actionType: string }
function next(game: Voyage, key: string) {
  const seat = game.seat(key);
  const task = seat.task as Task;
  assert.ok(task);
  const { actionId, expectedStateVersion, actionType: type } = task;
  const candidates = (seat.privateState as { achievementCandidates: { id: string }[] }).achievementCandidates;
  const action = type === "choose_achievement" ? { type, achievementId: candidates[0]!.id } :
    type === "vote_carryover" ? { type, approve: true } :
    type === "take_turn" ? { type, marketPositions: [] } : { type };
  return { actionId, expectedStateVersion, action };
}

test("voyage rejects wrong seats, rolls back invalid moves and remembers action receipts on restart", t => {
  const { game, keys, reload } = fixture(t);
  const start = next(game, keys.aster);
  const lobby = game.watch();
  assert.throws(() => game.act(keys.beidou, start));
  assert.throws(() => game.act(keys.aster, { ...start, expectedStateVersion: start.expectedStateVersion - 1 }));
  assert.deepEqual(reload().watch(), lobby);
  const receipt = game.act(keys.aster, start);
  const restarted = reload();
  assert.deepEqual(restarted.act(keys.aster, start), { ...receipt, replayed: true });
  assert.throws(() => restarted.act(keys.aster, { ...start, action: { type: "take_turn", marketPositions: [] } }));
  assert.deepEqual(restarted.watch(), game.watch());
  assert.equal(restarted.watch().frames.length, 2);
  assert.throws(() => restarted.setup());
});

test("watch is public but seat data is private; a waiting seat gets its turn directly", async t => {
  const { game, keys } = fixture(t);
  const server = createVoyageServer(game);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = "http://127.0.0.1:" + address.port;
  const auth = (key: string) => ({ Authorization: "Bearer " + key });
  const post = (key: string, body: unknown, path = "/api/act") =>
    fetch(base + path, { method: "POST", headers: auth(key), body: JSON.stringify(body) });
  assert.equal((await fetch(base + "/api/seat")).status, 401);
  assert.equal((await fetch(base + "/api/seat", { headers: auth("0".repeat(64)) })).status, 401);
  assert.equal((await fetch(base + "/api/watch?after=-1")).status, 400);
  assert.equal((await fetch(base + "/api/watch", { headers: { Origin: "https://example.invalid" } })).status, 403);
  assert.equal((await post(keys.aster, { text: "premature" }, "/api/interview")).status, 409);
  const start = next(game, keys.aster);
  assert.equal((await post(keys.yechen, start)).status, 409);
  assert.equal((await post(keys.aster, start)).status, 200);
  const waiting = fetch(base + "/api/seat?wait=1", { headers: auth(keys.beidou), signal: AbortSignal.timeout(5000) });
  for (let i = 0; i < 200 && !game.events.listenerCount("turn"); i++) await delay(5);
  assert.equal(game.events.listenerCount("turn"), 1);
  const selection = { ...next(game, keys.aster), say: "secret-selection" };
  assert.equal((await post(keys.aster, selection)).status, 200);
  const mine = await (await waiting).json() as { playerId: string; task: Task };
  assert.equal(mine.playerId, "beidou");
  assert.equal(mine.task.actionType, "choose_achievement");
  assert.equal(game.events.listenerCount("turn"), 0);
  const replay = await (await post(keys.aster, selection)).json() as { replayed: boolean };
  assert.equal(replay.replayed, true);
  const visible = await (await fetch(base + "/api/watch?after=1")).text();
  assert.deepEqual(JSON.parse(visible), game.watch(1));
  assert.equal(game.watch(1).frames.length, 2);
  assert.doesNotMatch(visible, /secret-selection|actionId|privateState|achievementCandidates|chosenAchievement|threadId|keyHash|token/i);
  for (const key of Object.values(keys)) assert.ok(!visible.includes(key));
});

test("three direct seats finish without a dispatcher; final results and interviews survive recovery", t => {
  const { game, keys, reload } = fixture(t);
  assert.throws(() => game.interview(keys.aster, "premature"));
  for (let step = 0; step < 100 && !game.watch().finishedAt; step++) {
    const ready = Object.values(keys).filter(key => game.seat(key).task);
    assert.equal(ready.length, 1);
    const key = ready[0]!;
    game.act(key, next(game, key));
  }
  const { startedAt, finishedAt, frames } = game.watch();
  assert.ok(startedAt && finishedAt && finishedAt >= startedAt);
  assert.ok(frames.some(frame => frame.pass));
  assert.ok(frames.some(frame => frame.kind === "vote_carryover"));
  assert.ok(frames.at(-1)!.highlight);
  assert.equal((frames.at(-1)!.state.finalResults as unknown[]).length, 3);
  for (const frame of frames.slice(0, -1)) assert.deepEqual(frame.state.finalResults, []);
  assert.throws(() => game.interview(keys.beidou, " "));
  game.interview(keys.yechen, "  下次再战  ");
  assert.deepEqual(reload().watch().interviews, { yechen: "下次再战" });
  assert.deepEqual(reload().watch(), game.watch());
});

function replayPayload(html: string): ReturnType<Voyage["watch"]> {
  const match = html.match(/window\.__VOYAGE__=([\s\S]+?);<\/script>/);
  assert.ok(match);
  return JSON.parse(match[1]!);
}

test("a recovered replay reveals each seat's achievement only in the final frame", t => {
  const { game, keys, reload } = fixture(t);
  const chosen = new Map<string, string>();
  const offered = new Map<string, string>();
  game.act(keys.aster, { ...next(game, keys.aster), say: "public-opening" });
  for (let step = 0; step < 100 && !game.watch().finishedAt; step++) {
    const key = Object.values(keys).find(k => game.seat(k).task);
    assert.ok(key);
    const input = next(game, key);
    if (input.action.type === "choose_achievement") {
      const seat = game.identify(key);
      const { achievementCandidates } = game.seat(key).privateState as { achievementCandidates: AchievementConfig[] };
      for (const { id, name } of achievementCandidates) offered.set(id, name);
      const achievementId = achievementCandidates[chosen.size]!.id; // exercise all three choice positions
      chosen.set(seat, achievementId);
      game.act(key, { ...input, action: { type: "choose_achievement", achievementId }, say: "private-pick-" + seat });
    } else {
      game.act(key, input);
    }
  }
  assert.equal(chosen.size, 3);
  const { frames } = replayPayload(offlineReplay(reload().watch()));
  // The static JS includes the names of all achievements. Check the recorded
  // state, logs and speech, not the whole document or just finalResults.
  const preFinal = frames.slice(0, -1);
  const picks = preFinal.filter(frame => frame.kind === "choose_achievement");
  assert.deepEqual(picks.map(frame => frame.actor).sort(), [...chosen.keys()].sort());
  const before = JSON.stringify(preFinal);
  assert.match(before, /public-opening/);
  assert.doesNotMatch(before, /private-pick-|achievementCandidates|chosenAchievement|achievementId/);
  for (const [id, name] of offered) {
    assert.ok(!before.includes(id), `Candidate ID revealed early: ${id}`);
    assert.ok(!before.includes(name), `Candidate name revealed early: ${name}`);
  }
  const final = frames.at(-1)!.state;
  assert.equal(final.phase, "finished");
  const results = final.finalResults as { playerId: string; achievementId: string }[];
  assert.equal(results.length, chosen.size);
  assert.deepEqual(new Map(results.map(r => [r.playerId, r.achievementId])), chosen);
});

test("offline replay inlines assets and keeps untrusted commentary inside the JSON payload", t => {
  const { game, keys } = fixture(t);
  const say = "</script><script>alert(42)</script> $&";
  game.act(keys.aster, { ...next(game, keys.aster), say });
  const html = offlineReplay(game.watch());
  assert.doesNotMatch(html, /<script>alert\(42\)|(?:href|src)="\/voyage\.(?:css|js)"/);
  assert.deepEqual(replayPayload(html), game.watch());
});
