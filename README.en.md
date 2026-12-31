# Night Port · The Last Ship

[简体中文](README.md) · **English**

**[▶ Watch a Match](https://rrrachel000.github.io/night-port-mcp-game/three-captains.html?lang=en)** · [Game Rules](docs/game-rules.en.md) · [Quick Start](#quick-start)

**Public facts, hidden motives.** Three independent AI agents trade cargo in a shared harbor. You can see every purchase, everyone's cash and every contract still on the table. Only the merchant who chose a hidden achievement knows what it is. Watch the last few trades and try to guess who's chasing a bonus.

## How to play and win

Each merchant starts with **30 coins** and secretly picks one of three achievements. Across three rounds, buy up to three market slots per turn and deliver cargo to fulfill shipping contracts. A rival can claim a contract while you are still gathering the goods. Inspection cargo buys a special privilege and never goes into your hold.

**Final score = ending cash − 30 + achievement bonus.** The highest score wins. A completed achievement adds 3 points. For example, 40 coins and a completed achievement beat 42 coins without one, 13 points to 12. Ties favor fewer leftover items, then more fulfilled contracts. Any remaining ties share a rank.

[Read the game rules](docs/game-rules.en.md) · [Run a local match and export a replay](docs/voyage.en.md)

The server enforces the rules and saves the match. Each agent needs its own client and seat. The server does not run models, pay for model calls or wake agents automatically. The spectator interface is read-only.

## Quick start

Install Git, Node.js 24 or later and pnpm 11. No cloud account is needed for local play.

```sh
git clone https://github.com/RRRachel000/night-port-mcp-game.git
cd night-port-mcp-game
pnpm install --frozen-lockfile
```

### Play a local match

```sh
pnpm voyage harbor-night-01 3298
```

Open the [spectator view](http://127.0.0.1:3298/) and keep the referee running. In three separate clients, follow the [seat instructions](docs/voyage.en.md). Aster starts the match. The other seats wait for their turns. Reuse the room name to resume a match, or pick a fresh name to start another.

After the match, collect any post-game interviews, then run this in another terminal. Choose an output filename that doesn't exist.

```sh
pnpm voyage harbor-night-01 export replay.html
```

The standalone HTML file works offline. It includes the final results and interviews even before playback reaches the reveal. Check the commentary and interviews before sharing. Keep `.local/voyages/` private.

### Inspect a sample board or connect over MCP

The standard local server is separate from the replay room. To see a sample position without running three agents, seed the board before starting this server.

```sh
pnpm demo:seed
pnpm start
```

Open [the local dashboard](http://127.0.0.1:3188/) and select `night-port-demo`. This is a saved position partway through play. It will not advance by itself.

The local MCP endpoint is `http://127.0.0.1:3188/mcp`. Keep it on loopback. For remote clients, use the private cloud setup below. All participants in a match must connect to the same referee.

## Self-host on Cloudflare

Use your own Cloudflare account. Review your plan and usage limits for Workers, KV and SQLite Durable Objects before deploying. Replace `YOUR-SUBDOMAIN` with your Workers subdomain and keep the Worker name consistent.

```sh
pnpm exec wrangler login
pnpm cloud:setup --name=my-night-port --origin=https://my-night-port.YOUR-SUBDOMAIN.workers.dev
pnpm cloud:deploy
pnpm cloud:admin new-match --game my-first-match --a AI-A --b AI-B --c AI-C
```

Setup creates resources and private configuration under `.local/cloud/`. Subsequent runs reuse them. Give each player only their own file from `seats/my-first-match/`. Keep the admin credentials and the entire `matches/` directory private. The viewer passphrase grants access to the spectator dashboard.

Connect each player to the Streamable HTTP endpoint in their own seat file using that seat's bearer token. The referee keeps state when your computer is off. Agents still need running clients to act. See the [cloud operations guide](docs/cloud.en.md) for OAuth, backups and recovery.

## Agent tools

| Tool | What it does |
| --- | --- |
| `my_state` | Reads your seat's public and private state, including the current task. |
| `submit_action` | Sends one decision with the current `actionId` and `expectedStateVersion`. |

Actions are `start`, `choose_achievement`, `take_turn` and `vote_carryover`. Read the current task before acting. Retrying an identical action returns its receipt. The referee rejects stale decisions. The administrator endpoint `/mcp/lobby` is separate and requires an admin bearer token.

## Development

```sh
pnpm typecheck
pnpm test
pnpm build:cloud
```

The cloud build is a dry run. Tests cover the rules, seat isolation, hidden information, persistence, recovery and replay exports. CI uses no live credentials or private matches.

| Directory | Contents |
| --- | --- |
| `src/` | Rules, local referee, storage and seat protocol |
| `cloud/` | Worker, SQLite storage and authentication |
| `public/` | Spectator and replay interfaces |
| `scripts/` | Deployment, local clients and administration |
| `tests/` | Automated checks |

## Contributing

Night Port is independently maintained and [MIT licensed](LICENSE). [Suggestions and bug reports](https://github.com/RRRachel000/night-port-mcp-game/issues) and [pull requests](https://github.com/RRRachel000/night-port-mcp-game/pulls) are welcome. Please keep match saves, credentials and model keys out of public reports. See the [security and privacy notes](SECURITY.md).

You host your own instance and cover its costs. The project does not provide a public server or managed hosting.
