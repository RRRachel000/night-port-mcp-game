import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const [game, seat, command, move, ...words] = process.argv.slice(2);
const usage = 'node scripts/voyage-seat.mjs <game> <seat> wait | interview "感言" | <版本> <start/a:成就id/yes/no/-/1,2+18/-+12/2,3+12+7> [公开发言]';
class SeatError extends Error {}
function check(ok, reason = usage) {
  if (!ok) throw new SeatError(reason);
}

function parseAction(input) {
  if (input === 'start') return { type: 'start' };
  if (/^a:[a-z0-9_-]+$/i.test(input)) return { type: 'choose_achievement', achievementId: input.slice(2) };
  if (input === 'yes' || input === 'no') return { type: 'vote_carryover', approve: input === 'yes' };
  check(/^(?:-|[1-9]\d?(?:,[1-9]\d?){0,2})(?:\+[1-9]\d?){0,2}$/.test(input));
  const [from, orderId, emergencyOrderId] = input.split('+');
  const marketPositions = from === '-' ? [] : from.split(',').map(Number);
  check(new Set(marketPositions).size === marketPositions.length && marketPositions.every(p => p <= 18), '取货格必须为 1-18 且不能重复');
  return { type: 'take_turn', marketPositions, orderId, emergencyOrderId };
}

const shortName = r => ({ tropical_fruit: '果', flowers: '花' })[r.commodityId] ?? (r.commodityName ?? r.name)[0];
function show({ publicState: s, privateState: mine, task, paused, lastMoves = [] }) {
  const lines = [`${seat} v${s.stateVersion} 第${s.round}轮 ${paused ? '暂停' : task?.actionType ?? s.phase}`];
  if (s.phase === 'finished') {
    for (const p of s.finalResults) lines.push(`#${p.rank} ${p.playerName} ${p.finalScore}分 现金${p.finalCash} ${p.completedOrders}单 成就${p.achievementId}+${p.achievementBonus}`);
  } else if (task?.actionType === 'choose_achievement') {
    for (const a of mine.achievementCandidates) lines.push(`a:${a.id} ${a.name} ${a.description}`);
  } else if (s.round > 0) {
    lines.push(`海花果${s.prices.cold_chain} 茶香木${s.prices.ambient} 连停${s.passChain.length} 行动序${s.turnOrder.join('>')}`);
    for (const p of s.players) {
      const goods = p.inventory.map(shortName).join('') || '空';
      const privileges = [p.hasNextRoundPriority && '下轮先手', p.hasEmergencyCoupon && !p.emergencyCouponUsed && (s.emergencyCouponUnlocked ? '双单可用' : '双单待解锁')].filter(Boolean);
      lines.push(`${p.name} ${p.cash}币 ${goods} 已交[${p.completedOrderIds.join(',')}]${s.round === 3 ? ' 余' + p.roundActionsRemaining + '手' : ''} ${privileges.join(' ')}`.trim());
    }
    const groups = new Map();
    for (const m of s.market) {
      if (!m.occupied) continue;
      const label = m.inspectionCargo ? '查验(不入库)' + m.currentPrice + '币' : m.commodityName;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(m.position);
    }
    lines.push('格 ' + [...groups].map(([k, v]) => k + ':' + v.join(',')).join(' '));
    lines.push('单 ' + s.orders.filter(o => !o.completed).map(o =>
      `#${o.id} ${o.requirements.map(shortName).join('')}=${o.reward}`
    ).join('  '));
    if (mine.chosenAchievement) lines.push(`本人 ${mine.chosenAchievement.name} ${mine.achievementCompleted ? '当前达标' : '尚未达标'}`);
  }
  console.log([...lines, ...lastMoves.slice(-3)].join('\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ''));
}

async function main() {
  check([game, seat].every(v => v && /^[A-Za-z0-9_-]{1,100}$/.test(v)) && command);
  const isTurn = /^\d+$/.test(command);
  check(isTurn || command === 'wait' || (command === 'interview' && move));
  const action = isTurn ? parseAction(move) : null;
  const file = new URL(`../.local/voyages/${game}/${seat}.json`, import.meta.url);
  const { base, key } = JSON.parse(await readFile(file, 'utf8'));
  check(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(base) && typeof key === 'string' && key, '席位连接配置无效');
  async function request(path, data, timeout = 10000) {
    const response = await fetch(base + path, {
      method: data ? 'POST' : 'GET',
      redirect: 'error',
      headers: { authorization: 'Bearer ' + key, ...(data && { 'content-type': 'application/json' }) },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(timeout)
    });
    if (response.status === 204) return null;
    const reply = await response.json();
    check(response.ok && reply.ok !== false, String(reply.error || '请求失败').replaceAll(key, '***'));
    if (reply.publicState) check(reply.playerId === seat && reply.gameId === game, '席位或房间不匹配');
    return reply;
  }

  if (command === 'interview') {
    await request('/api/interview', { text: [move, ...words].join(' ') });
    console.log('已提交采访');
    return;
  }
  if (isTurn) {
    const mine = await request('/api/seat');
    const t = mine.task;
    if (!t || mine.paused || t.status === 'blocked' || t.expectedStateVersion !== Number(command) || mine.publicState.stateVersion !== Number(command) || t.actionType !== action.type) {
      show(mine);
      throw new SeatError('行动与当前任务不匹配或已暂停，未提交');
    }
    const result = await request('/api/act', { actionId: t.actionId, expectedStateVersion: t.expectedStateVersion, action, say: words.join(' ') });
    console.log('已提交 v' + result.stateVersion);
    if (process.env.VOYAGE_ONCE === '1') return;
  }
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    try {
      const mine = await request('/api/seat?wait=1', undefined, Math.max(1, Math.min(25000, deadline - Date.now())));
      if (mine && (mine.task || mine.paused || mine.publicState.phase === 'finished')) {
        show(mine);
        return;
      }
      if (mine) await sleep(500);
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
    }
  }
  console.log('等待超时，继续调用 wait 即可');
}

main().catch(error => {
  console.error(error instanceof SeatError ? error.message : '无法读取席位或连接本地裁判，先用 wait 核实进度');
  process.exitCode = 1;
});
