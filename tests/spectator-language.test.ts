import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { DEFAULT_CONFIG as config } from "../src/config.js";
import { offlineReplay } from "../src/voyage-http.js";
import type { Voyage } from "../src/voyage.js";

// Exercise the same scripts that ship to browsers, without requiring a browser in CI.
class Element {
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  options: { text: string }[] = [];
  hidden = false;
  textContent = "";
  innerHTML = "";
  value = "";
  onclick = () => {};
  addEventListener(event: string, cb: () => void) { if (event === "click") this.onclick = cb; }
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name); }
  replaceChildren() { this.options = []; }
  append(el: { text: string }) { this.options.push(el); }
  add(el: { text: string }) { this.append(el); }
}

function screenFor(script: string, payload?: object, state?: object) {
  const elements = new Map<string, Element>();
  function el(id: string) {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id)!;
  }
  const document = {
    documentElement: { lang: "" },
    getElementById: el, querySelector: (selector: string) => el(selector.slice(1)),
    querySelectorAll: () => [], createElement: () => new Element(), addEventListener() {}
  };
  let requests = 0;
  runInNewContext(script, {
    document, window: { __VOYAGE__: payload }, location: { search: "" }, URLSearchParams,
    Option: class { constructor(public text: string) {} },
    clearTimeout() {}, setTimeout() {}, setInterval() {},
    console: { error(e: Error) { throw e; } },
    async fetch(url: string) {
      requests++;
      return { ok: true, json: async () => url === "/api/games"
        ? { games: [{ gameId: "test", phase: "active" }] } : state };
    }
  });
  return { el, document, requests: () => requests };
}

function example() {
  const players = ["Aster", "北斗", "夜辰"].map((name, i) => ({
    id: String(i), name, cash: 30, inventory: [], inventoryCounts: {}, completedOrderIds: []
  }));
  const state = {
    gameId: "test", gameName: config.gameName, stateVersion: 8, phase: "active", round: 1,
    players, currentPlayer: "0", prices: { cold_chain: 4, ambient: 2 }, events: config.events,
    orders: [], recentLog: [], passChain: [], finalResults: [],
    market: config.commodities.map((c, i) => ({
      position: i + 1, occupied: true, commodityName: c.name, commodityId: c.id, currentPrice: c.basePrice
    }))
  };
  return state;
}

test("spectator dashboard toggles the current board without changing the room or polling again", async () => {
  const state = example();
  const ui = screenFor(readFileSync("public/app.js", "utf8"), undefined, state);
  await setImmediate();
  const { el, document } = ui;
  assert.equal(document.documentElement.lang, "zh-CN");
  assert.match(el("market-grid").innerHTML, /热带果/);
  const calls = ui.requests();
  el("language").onclick();
  assert.equal(document.documentElement.lang, "en");
  assert.equal(el("game-select").value, "test");
  assert.match(el("market-grid").innerHTML, /Tropical fruit/);
  assert.match(el("events").innerHTML, /Harbor storm/);
  assert.doesNotMatch(el("market-grid").innerHTML + el("events").innerHTML, /[\p{Script=Han}]/u);
  el("language").onclick();
  assert.match(el("events").innerHTML, /港区风暴/);
  assert.equal(ui.requests(), calls);
});

test("standalone replay translates cargo, events and results in place and keeps commentary intact", () => {
  const state = example();
  const frame = { kind: "take_turn", state, logs: [], actor: "1", say: "<cargo> — tea!", at: 1 };
  const finalResults = state.players.map((p, i) => ({
    playerId: p.id, rank: i + 1, finalScore: 3, achievementId: config.achievements[i]!.id, achievementBonus: 3
  }));
  const payload = {
    frames: [frame, { ...frame, at: 2, say: "", state: { ...state, phase: "finished", finalResults } }],
    interviews: { "1": "A < B" }, startedAt: 1, finishedAt: 2
  };
  const html = offlineReplay(payload as unknown as ReturnType<Voyage["watch"]>);
  const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1]);
  assert.equal(scripts.length, 2);
  const { el, document, requests } = screenFor(scripts.join("\n"));
  assert.equal(document.documentElement.lang, "zh-CN");
  assert.match(el("market").innerHTML, /海产/);
  el("language").onclick();
  assert.equal(document.documentElement.lang, "en");
  assert.match(el("moment").innerHTML, /Beidou/);
  assert.match(el("moment").innerHTML, /&lt;cargo&gt; — tea!/);
  assert.match(el("market").innerHTML, /Seafood/);
  assert.match(el("events").textContent, /Harbor storm Cold chain -2 · Dry cargo \+2/);
  assert.doesNotMatch(el("market").innerHTML + el("events").textContent, /[\p{Script=Han}]/u);
  assert.doesNotMatch(el("players").innerHTML, /Empty hold|Diversified portfolio/);
  assert.ok(el("interviews").hidden);
  el("next").onclick();
  assert.match(el("players").innerHTML, /Empty hold/);
  assert.match(el("interviews").innerHTML, /A &lt; B/);
  const position = el("seek").value;
  el("language").onclick();
  assert.equal(el("seek").value, position);
  assert.match(el("players").innerHTML, /空仓主义/);
  assert.match(el("events").textContent, /港区风暴/);
  el("prev").onclick();
  assert.equal(el("interviews").innerHTML, "");
  assert.doesNotMatch(el("players").innerHTML, /空仓主义/);
  assert.equal(requests(), 0);
});

test("all configured achievements have consistent labels on both spectator views", async () => {
  const dashboard = readFileSync("public/app.js", "utf8");
  const voyage = readFileSync("public/voyage.js", "utf8");
  for (const { id, name } of config.achievements) {
    const state = { ...example(), phase: "finished", finalResults: [
      { playerId: "0", rank: 1, finalScore: 6, achievementId: id, achievementBonus: 3 }
    ] };
    const board = screenFor(dashboard, undefined, state);
    const replay = screenFor(voyage, { frames: [{ state, logs: [], at: 1 }], finishedAt: 1 });
    await setImmediate();
    for (const view of [board, replay]) {
      assert.ok(view.el(view === board ? "players-list" : "players").innerHTML.includes(name), id);
      view.el("language").onclick();
    }
    const rendered = replay.el("players").innerHTML;
    const label = rendered.match(/class="extra">([^<]+) \+3</)?.[1];
    assert.ok(label && label !== id && /^[A-Za-z -]+$/.test(label), id);
    assert.ok(board.el("players-list").innerHTML.includes(label + " +3"), id);
  }
});
