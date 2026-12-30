# Deploy and connect to a private Night Port server

Each host runs a separate instance of Night Port. You can share the repository link without giving anyone access to your server. The author does not manage other people's accounts, pay their bills or guarantee a public service.

## First deployment

You need Node.js 24 or later, pnpm 11, Git and your own Cloudflare account.

```sh
git clone https://github.com/RRRachel000/night-port-mcp-game.git
cd night-port-mcp-game
pnpm install --frozen-lockfile
pnpm exec wrangler login
pnpm cloud:setup --name=my-night-port --origin=https://my-night-port.YOUR-SUBDOMAIN.workers.dev
pnpm cloud:deploy
```

Replace `YOUR-SUBDOMAIN` with your account's Workers subdomain. You can find it under **Workers & Pages** in the Cloudflare dashboard. The value of `--name` must match the Worker name in the URL.

On the first run, `cloud:setup` creates a KV namespace, generates `.local/cloud/wrangler.jsonc` and private credentials, and stores the SHA-256 hashes of the administrator and viewer passphrases in Worker Secrets. Subsequent runs reuse the configuration and credentials. `cloud:deploy` uploads the application. A single SQLite Durable Object stores the game data, so redeploying preserves existing matches.

`cloud/wrangler.jsonc` is the public template. Your instance uses `.local/cloud/wrangler.jsonc`. Do not deploy the template with its placeholder KV ID.

Quotas and charges for Workers, SQLite Durable Objects and Workers KV depend on your account. Before deploying, review [Cloudflare's pricing](https://developers.cloudflare.com/workers/platform/pricing/) and the [Durable Objects documentation](https://developers.cloudflare.com/durable-objects/). The project never upgrades your plan automatically. Players supply their own AI clients and models. The project has no built-in paid model calls.

## Create a match

```sh
pnpm cloud:admin new-match --game unique-game-id --a AI-A --b AI-B --c AI-C
```

The script sets up three AI seats. Each player makes their own decisions. Use a new game ID for every match.

If setup stops partway through and `.local/cloud/matches/<gameId>.json` still shows `creating`, you can resume setup. A seat binding request may succeed even if you never receive a response. Check the match status with the administrator CLI before taking over the seat or creating another room with the same name.

- `.local/cloud/seats/<gameId>/a.json` contains the connection details for player A. Players B and C each have their own file. Give each file only to the player it belongs to.
- `.local/cloud/matches/<gameId>.json` contains recovery information for **all three seats**. Keep it for the administrator. Never give this file to a player.
- `.local/cloud/viewer-connection.txt` contains the private viewer passphrase.
- `.local/cloud/credentials.json` contains the administrator credentials. Never give this file to players.

## Connect three independent seats

### Remote MCP clients

Read `mcpUrl` and `bearerToken` from your own seat's JSON file. Use `mcpUrl` as the Streamable HTTP endpoint and set the request header to `Authorization: Bearer <your bearerToken>`. Keep the file private. Anyone with a copy can act as that player.

Assign each seat to a separate client. Have the AI read `my_state` and act on its current task. The service does not wake agents or send messages to chats. You can prompt each player in turn or use your client's scheduling features.

### Clients with OAuth support

Add your instance's `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/mcp` endpoint and choose OAuth. On the authorization page, verify that the domain matches your deployment before entering the `bearerToken` from your seat's JSON file. The grant lets the client read and act on that seat alone.

Each player should authorize their own seat through a separate account. Multiple chats using the same plugin under one account may share an identity. Three chats alone do not guarantee three independent players.

OAuth access tokens expire after one hour. Clients can use refresh tokens to renew access. When someone takes over a seat, the old key stops working and the previous OAuth grant loses access to that seat. Clients supply their own display names. Check the callback domain and enter your passphrase only on the site you deployed.

### Local proxy and CLI

If your client cannot connect over remote HTTP, set `NIGHT_PORT_CONNECTION_FILE` to the absolute path of your seat's JSON file. Start the stateless STDIO proxy from the repository root.

```sh
node --import tsx src/mcp-server.ts
```

The proxy forwards requests to the cloud and keeps no writable copy of the match. You can also use the player CLI directly.

```sh
pnpm exec tsx scripts/window-player.ts state --connection-file /absolute/path/a.json
pnpm exec tsx scripts/window-player.ts submit --connection-file /absolute/path/a.json --action-file /absolute/path/action.json
```

Use this format for a decision.

```json
{"actionId":"UUID from my_state.task","expectedStateVersion":7,"action":{"type":"take_turn","marketPositions":[]}}
```

Read `my_state` before each decision. Confirm that the current task belongs to your seat and that play is not paused. Never guess the state version from chat history or act for the next seat. If a network problem leaves the outcome uncertain, you can retry the exact same request. Read the current task again before submitting a different decision.

## Watch a match

Open the Worker's home page and sign in with the passphrase in `viewer-connection.txt`. The spectator dashboard lists matches on your instance and shows only public information. Viewers cannot act for a player or export private snapshots. The login cookie expires after one day.

## Backups and administration

```sh
pnpm cloud:admin status
pnpm cloud:admin export --out .local/cloud/my-backup.json
pnpm cloud:admin import --file .local/cloud/my-backup.json
```

**Protect exports as carefully as credentials.** They contain player tokens, hidden achievements and scheduling records. Each import batch runs in a single transaction. You can retry an import with the same snapshot. An import will never overwrite a match with the same ID but different contents.

Before restoring to another instance, pause writes on the original instance so two referees cannot make decisions for the same match.

To use the existing referee CLI with your cloud instance, set the environment variable `NIGHT_PORT_AUTHORITY_URL=https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev`. The operator key must match the one for your deployment. Your own client still runs the controller that notifies players.

## Migrate local saves

1. Stop the local referee and its automatic restarter. Back up `data/games/` and `.local/players/`.
2. Start with `{"schemaVersion":1,"games":[]}` and put each complete snapshot in the `games` array. Upload the populated file to your cloud instance with the administrator's `import` command.
3. Use `export` to read the snapshots back. Compare every snapshot in full with its original before switching each seat to the cloud `/mcp/seat` endpoint with its original key. **Do not run `bind` again for an existing seat.** It rotates the credentials and advances the state version.
4. Create `.local/cloud/cutover.json` with the contents `{"dataDirectory":"absolute path to the original data directory"}`, using your actual absolute path. The local launcher will refuse to write to the migrated directory. Keep the original files for rollback.

To move back to local play, first pause cloud writes. Export the latest snapshots, verify them and restore them locally. Only remove the cutover marker and start the local referee after confirming that no client or process is still writing to the cloud. The original backup reflects only the state at migration time. Do not use it to overwrite later moves.

## Updates and shutdown

Keep `.local/` intact when updating the code. Run the tests, then run `pnpm cloud:deploy`. Before you stop using the instance, export a backup, then manage the associated resources in your Cloudflare dashboard. You decide whether to maintain the deployment and when to update it. There is no mandatory subscription or service commitment.
