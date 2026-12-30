const $ = (selector) => document.querySelector(selector);
const gameSelect = $("#game-select");
const refreshButton = $("#refresh-button");
const connectionStatus = $("#connection-status");
const dashboard = $("#dashboard");
const logPanel = $("#log-panel");
const emptyState = $("#empty-state");

let selectedGameId = new URLSearchParams(location.search).get("game");
let renderedVersion = null;
let renderedAutomation = null;
let lastSynchronizedAt = null;

const commodityCategory = {
  seafood: "cold_chain",
  flowers: "cold_chain",
  tropical_fruit: "cold_chain",
  tea: "ambient",
  spices: "ambient",
  timber: "ambient"
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const languageButton = $("#language");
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

function automationMessage(state) {
  const info = state.automation;
  if (!info || !english) return info?.message ?? "";
  const who = playerName(state, info.playerId);
  switch (info.status) {
    case "finished": return "Match over. Automatic dispatch has stopped.";
    case "not_configured": return "Automatic dispatch has not been set up.";
    case "paused": return "Dispatch paused.";
    case "waiting_seats": return "Waiting for all three seats.";
    case "waiting_human": return `Waiting for ${who} to act.`;
    case "unbound": return `Waiting for a client to connect to ${who}.`;
    case "waiting_manual": return `Waiting for ${who}'s manual controller.`;
    case "pending": return `Waiting to notify ${who}.`;
    case "leased": return `Notifying ${who}.`;
    case "awaiting_action": return `${who} has been notified. Waiting for a move.`;
    case "retry_wait": return `Waiting to retry dispatch for ${who}.`;
    case "blocked": return info.failure === "credential_unavailable"
      ? `Reconnect ${who}'s seat to resume.` : `Retries exhausted for ${who}. Recovery required.`;
    case "awaiting_recovery": return `${who} timed out. Waiting for the host to confirm the result and resume.`;
    default: return info.message;
  }
}

// Translate only the referee's structured entries. Keep players' names and custom messages intact.
function logText(entry, state) {
  if (!english) return entry.message;
  const data = entry.data ?? {};
  const who = playerName(state, data.playerId ?? data.creatorPlayerId);
  switch (entry.type) {
    case "player_joined": return `${who} joined the room.`;
    case "achievement_chosen": return `${who} locked in a hidden achievement.`;
    case "game_started": return "The voyage has started. Choose a hidden achievement.";
    case "game_created": return `${who} created the room as its AI host.`;
    case "controller_replaced": return `${who} reconnected with the same seat and game state.`;
    case "player_passed": return `${who} passed.`;
    case "items_purchased": {
      const count = data.positions?.length ?? 0;
      return `${who} bought ${count} ${count === 1 ? "item" : "items"} for ${data.totalCost} ${data.totalCost === 1 ? "coin" : "coins"}.`;
    }
    case "order_settled": return `${who} fulfilled contract #${data.orderId} for ${data.reward} coins.`;
    case "emergency_order_settled": return `${who} used an emergency voucher to fulfill contract #${data.orderId} for ${data.reward} coins.`;
    case "market_sold_out": return "The market sold out. All 18 berths have been restocked with regular cargo.";
    case "carryover_vote": return data.approve
      ? `${who} voted to carry over open contracts at the same rates.` : `${who} voted to keep trading this round.`;
    case "carryover_rejected": return "The carryover vote failed. Trading resumes.";
    case "round_started": return `Round ${entry.round} began with a fresh market.`;
    case "pass_refill": return `Restocked ${data.emptySlots} empty ${data.emptySlots === 1 ? "berth" : "berths"} after three passes.`;
    case "carryover_vote_opened": return "Three passes with a full market. A unanimous vote is needed to carry over open contracts.";
    case "game_finished":
      if (entry.message.includes("委托")) return "All contracts fulfilled. The voyage is over.";
      if (entry.message.includes("Pass")) return "Three passes with a full market ended the voyage.";
      return "All final round actions used. The voyage is over.";
    default: return entry.message;
  }
}

function phaseLabel(phase) {
  return ({
    lobby: t("等待入席", "Waiting for players"),
    achievement_selection: t("秘密选择", "Choosing achievements"),
    active: t("港区营业", "Trading"),
    carryover_vote: t("结转表决", "Carryover vote"),
    finished: t("本航次结束", "Voyage complete")
  })[phase] ?? phase;
}

// Only localize built-in display names. Player-provided names remain unchanged.
const builtInNames = new Map([
  ["北斗", "Beidou"], ["夜辰", "Yechen"],
  ["海岬商会", "Cape Merchants"], ["北斗行栈", "North Star Trading"], ["灯塔贸易", "Lighthouse Trading"]
]);
function playerName(state, playerId) {
  const raw = state.players.find((player) => player.id === playerId)?.name ?? playerId ?? "—";
  return english ? builtInNames.get(raw) ?? raw : raw;
}

let rooms = [];
let currentState = null;
let connection = "connecting";

function setConnection(kind) {
  connection = kind;
  const lastSync = lastSynchronizedAt ? t(" · 上次 ", " · Last sync ") + lastSynchronizedAt.toLocaleTimeString() : "";
  connectionStatus.className = `connection-status ${kind}`;
  connectionStatus.textContent = {
    connecting: t("正在连接", "Connecting"),
    syncing: t("同步中", "Syncing"),
    online: t("已同步", "Synced"),
    waiting: t("等待开港", "Waiting for a room"),
    error: t("连接中断", "Disconnected") + lastSync
  }[kind];
}

function renderRooms() {
  gameSelect.replaceChildren();
  for (const room of rooms) {
    const option = document.createElement("option");
    option.value = room.gameId;
    const phase = room.gameId === currentState?.gameId ? currentState.phase : room.phase;
    option.textContent = `${room.gameId} · ${phaseLabel(phase)}`;
    gameSelect.append(option);
  }
  if (selectedGameId) gameSelect.value = selectedGameId;
}

function renderWaiting() {
  document.title = t("不夜港 · 观战台", "Night Port · Spectator dashboard");
  $("#game-title").textContent = t("不夜港：最后一班船", "Night Port · The Last Ship");
  $("#phase-value").textContent = t("等待房间", "Waiting for a room");
  $("#version-value").textContent = t("状态版本 —", "Version —");
  for (const id of ["#round-value", "#cold-chain-price", "#ambient-price", "#current-player"]) {
    $(id).textContent = "—";
  }
  $("#events").replaceChildren();
}

function renderLanguage() {
  document.documentElement.lang = t("zh-CN", "en");
  languageButton.lang = t("en", "zh-CN");
  languageButton.textContent = t("English", "中文");
  languageButton.setAttribute("aria-label", t("Switch to English", "切换为中文"));
  for (const el of document.querySelectorAll("[data-en]")) {
    el.dataset.zh ??= el.textContent;
    el.textContent = t(el.dataset.zh, el.dataset.en);
  }
  for (const [key, attr] of [["aria", "aria-label"], ["title", "title"]]) {
    for (const el of document.querySelectorAll(`[data-${key}-en]`)) {
      el.dataset[key + "Zh"] ??= el.getAttribute(attr);
      el.setAttribute(attr, t(el.dataset[key + "Zh"], el.dataset[key + "En"]));
    }
  }
  renderRooms();
  setConnection(connection);
  if (currentState) render(currentState);
  else renderWaiting();
}

languageButton.addEventListener("click", () => {
  english = !english;
  renderLanguage();
});

async function loadGames() {
  const response = await fetch("/api/games", { cache: "no-store" });
  if (!response.ok) throw new Error(t("无法读取房间列表", "Unable to load rooms"));
  const body = await response.json();
  rooms = body.games ?? [];
  if (rooms.length === 0) {
    selectedGameId = null;
    renderRooms();
    showEmpty();
    return false;
  }
  if (!rooms.some((room) => room.gameId === selectedGameId)) selectedGameId = rooms[0].gameId;
  renderRooms();
  return true;
}

async function loadState(force = false) {
  try {
    setConnection("syncing");
    if (!selectedGameId && !await loadGames()) return;
    const gameId = selectedGameId;
    const response = await fetch(`/api/games/${encodeURIComponent(gameId)}`, { cache: "no-store" });
    if (!response.ok) throw new Error(t("房间状态不可用", "Room state unavailable"));
    const state = await response.json();
    if (gameId !== selectedGameId) return;
    const automation = JSON.stringify(state.automation ?? null);
    if (force || state.stateVersion !== renderedVersion || automation !== renderedAutomation) {
      const previousPhase = currentState?.phase;
      currentState = state;
      if (state.phase !== previousPhase) renderRooms();
      render(state);
      renderedVersion = state.stateVersion;
      renderedAutomation = automation;
    }
    setConnection("online");
    lastSynchronizedAt = new Date();
  } catch (error) {
    setConnection("error");
    console.error(error);
  }
}

function showEmpty() {
  currentState = null;
  renderedVersion = null;
  renderWaiting();
  $("#automation-status").hidden = true;
  emptyState.hidden = false;
  dashboard.hidden = true;
  logPanel.hidden = true;
  setConnection("waiting");
}

function render(state) {
  emptyState.hidden = true;
  dashboard.hidden = false;
  logPanel.hidden = false;
  const gameName = state.gameName === "不夜港：最后一班船" ? t(state.gameName, "Night Port · The Last Ship") : state.gameName;
  $("#game-title").textContent = gameName;
  $("#round-value").textContent = state.round ? `${state.round} / 3` : "—";
  $("#phase-value").textContent = phaseLabel(state.phase);
  $("#cold-chain-price").textContent = state.prices.cold_chain;
  $("#ambient-price").textContent = state.prices.ambient;
  $("#current-player").textContent = playerName(state, state.currentPlayer);
  $("#version-value").textContent = `${t("状态版本", "Version")} ${state.stateVersion}`;
  const automationStatus = $("#automation-status");
  automationStatus.hidden = !state.automation;
  automationStatus.textContent = automationMessage(state);
  automationStatus.dataset.status = state.automation?.status ?? "";
  renderEvents(state.events);
  renderOrders(state.orders);
  renderMarket(state.market);
  renderPassChain(state);
  renderPlayers(state);
  renderLog(state);
  document.title = `${gameName} · ${phaseLabel(state.phase)}`;
}

function renderEvents(events) {
  const pairs = events.length ? events.map(eventText) : [
    [t("等待事件", "Events pending"), t("开局后揭晓本轮价格变化", "Prices are revealed when the round starts")]
  ];
  $("#events").innerHTML = pairs.map(([title, effect]) =>
    `<div class="event-chip"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(effect)}</span></div>`
  ).join("");
}

function renderOrders(orders) {
  $("#order-count").textContent = `${orders.filter((order) => !order.completed).length}/${orders.length}`;
  $("#orders-list").innerHTML = orders.map((order) => {
    const requirements = order.requirements.map((item) =>
      `<span class="cargo-chip" data-category="${escapeHtml(commodityCategory[item.commodityId])}">${escapeHtml(cargoName(item.commodityId, item.name))}</span>`
    ).join("");
    const meta = [
      order.carriedOver ? `<span class="text-badge carried">${t("跨轮遗留", "Carried over")}</span>` : "",
      order.completed ? `<span class="text-badge">${t("已由 ", "Fulfilled by ")}${escapeHtml(order.completedBy)}${t(" 核销", "")}</span>` : "",
      Number.isFinite(order.theoreticalNetProfit) ? `<span class="text-badge">${t("理论净利", "Est. profit")} ${order.theoreticalNetProfit}</span>` : ""
    ].filter(Boolean).join("");
    return `<article class="order-card ${order.completed ? "completed" : ""}">
      <div class="order-card-header"><span class="order-number">${t("航运委托", "Contract")} #${escapeHtml(order.id)}</span><span class="reward">${escapeHtml(order.reward)}</span></div>
      <div class="requirements">${requirements}</div>
      <div class="order-meta">${meta}</div>
    </article>`;
  }).join("");
}

function renderMarket(market) {
  $("#market-grid").innerHTML = market.map((slot) => {
    const position = escapeHtml(slot.position);
    const label = `${t("货位", "Berth")} ${position}${t("，", ", ")}`;
    if (!slot.occupied) {
      const empty = t("空位", "Empty");
      return `<article class="market-slot empty" aria-label="${label}${empty}"><span class="slot-number">#${position}</span><span>${empty}</span></article>`;
    }
    const cargo = escapeHtml(cargoName(slot.commodityId, slot.commodityName));
    const price = escapeHtml(slot.currentPrice);
    const details = cargo + t("，", ", ") + price + t("币", slot.currentPrice === 1 ? " coin" : " coins")
      + (slot.inspectionCargo ? t("，海关查验货", ", customs inspection") : "");
    return `<article class="market-slot ${slot.inspectionCargo ? "inspection-cargo" : ""}" data-category="${escapeHtml(slot.category)}" aria-label="${label}${details}">
      <span class="slot-number">SLOT #${position}</span>
      <strong class="slot-cargo">${cargo}</strong>
      <span class="slot-footer"><span class="slot-price">${price}</span>${slot.inspectionCargo ? `<span class="inspection-label">${t("海关查验", "Customs")}</span>` : ""}</span>
    </article>`;
  }).join("");
}

function renderPassChain(state) {
  const chain = state.passChain.map((id) => playerName(state, id));
  const remaining = state.endgameActionsRemaining
    ? Object.entries(state.endgameActionsRemaining).map(([id, value]) => `${playerName(state, id)} ${value}`).join(" · ")
    : null;
  $("#pass-chain").innerHTML = `<strong>${t("停手链：", "Passes · ")}</strong>`
    + (chain.length ? chain.map(escapeHtml).join(" → ") : t("暂无连续 Pass", "None"))
    + (remaining ? `<br><strong>${t("终局行动：", "Final actions left · ")}</strong>${escapeHtml(remaining)}` : "");
}

function resultBadge(state, id) {
  if (state.phase !== "finished") return "";
  const result = state.finalResults?.find((row) => row.playerId === id);
  if (!result) return "";
  const names = achievementNames.get(result.achievementId);
  const name = names ? t(...names) : result.achievementId;
  return `<span class="priority-note">#${escapeHtml(result.rank)} · ${escapeHtml(result.finalScore)}${t(" 分", " pts")} · ${escapeHtml(name)} +${escapeHtml(result.achievementBonus)}</span>`;
}

function renderPlayers(state) {
  $("#players-list").innerHTML = state.players.map((player) => {
    const inventory = Object.entries(player.inventoryCounts).map(([commodityId, count]) => {
      const first = player.inventory.find((item) => item.commodityId === commodityId);
      return `<span class="cargo-chip" data-category="${escapeHtml(commodityCategory[commodityId])}">${escapeHtml(cargoName(commodityId, first?.commodityName ?? commodityId))} ×${escapeHtml(count)}</span>`;
    }).join("");
    const specials = [
      player.hasNextRoundPriority ? t("持有下一轮首购权", "First pick next round") : "",
      player.hasEmergencyCoupon && !player.emergencyCouponUsed ? t("持有紧急核销券", "Emergency voucher") : ""
    ].filter(Boolean).join(" · ");
    return `<article class="player-card ${state.currentPlayer === player.id ? "current" : ""}">
      <div class="player-card-header"><div><h3>${escapeHtml(playerName(state, player.id))}</h3><span class="player-type">${escapeHtml(player.controllerType)}</span></div><span class="cash">${escapeHtml(player.cash)}</span></div>
      ${inventory ? `<div class="inventory-chips">${inventory}</div>` : `<p class="inventory-empty">${t("仓库为空", "No cargo")}</p>`}
      <div class="player-ledger"><span>${t("库存", "Cargo")} ${player.inventory.length}</span><span>${t("已完成", "Fulfilled")} ${player.completedOrderIds.length}</span>${player.roundActionsRemaining == null ? "" : `<span>${t("余", "Actions left")} ${escapeHtml(player.roundActionsRemaining)}${t(" 动", "")}</span>`}</div>
      ${specials ? `<span class="priority-note">${escapeHtml(specials)}</span>` : ""}
      ${resultBadge(state, player.id)}
    </article>`;
  }).join("");
}

function renderLog(state) {
  $("#log-list").innerHTML = [...state.recentLog].reverse().map((entry) =>
    `<li value="${escapeHtml(entry.sequence)}"><strong>R${escapeHtml(entry.round)}</strong> · ${escapeHtml(logText(entry, state))}</li>`
  ).join("");
}

gameSelect.addEventListener("change", () => {
  selectedGameId = gameSelect.value;
  renderedVersion = null;
  const url = new URL(location.href);
  url.searchParams.set("game", selectedGameId);
  history.replaceState(null, "", url);
  void loadState(true);
});

async function refresh() {
  try {
    if (await loadGames()) await loadState(true);
  } catch (error) {
    setConnection("error");
    console.error(error);
  }
}

refreshButton.addEventListener("click", refresh);
renderLanguage();
void refresh().then(() => setInterval(() => void loadState(), 2000));
