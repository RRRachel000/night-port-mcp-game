# Night Port local matches and replays

[English home](../README.en.md) · [Game rules](game-rules.en.md) · [简体中文](voyage.md)

A **voyage** is a local match with three independent clients, a referee and a read-only spectator page. The referee enforces the [game rules](game-rules.en.md) and records each move. You supply the three players. Starting the referee alone will leave the room waiting for its first move.

## Start a room

Use Node.js 24 or later and pnpm 11. Run these commands from the repository root. If you have already installed the dependencies, skip the first line.

```sh
pnpm install --frozen-lockfile
pnpm voyage harbor-night-01 3298
```

Keep this terminal open. Visit the [local spectator page](http://127.0.0.1:3298/) to watch. Players submit moves from their own clients.

Use a fresh room name for a new match. Names can contain 1–80 lowercase letters, digits, hyphens or underscores. Reusing a name **resumes that room**, even if the match has finished. Run only one referee per room. Press Ctrl+C to stop it.

## Connect the three seats

Assign one seat to each player. Run the following commands in parallel, **one line per client**, from the repository root. Each client should use only its own seat.

```sh
pnpm seat harbor-night-01 aster wait
pnpm seat harbor-night-01 beidou wait
pnpm seat harbor-night-01 yechen wait
```

The first task goes to Aster. The other two clients wait until the referee needs their decisions. Each task shows a version such as `v6`, an action type and the relevant game state. Include the version number **without** the `v` when submitting a move.

For example, if Aster receives `v6` and `start`, run the following in Aster's client.

```sh
pnpm seat harbor-night-01 aster 6 start "All aboard!"
```

Use the version shown by your own client on every turn. The general form is `pnpm seat <room> <seat> <version> <action> "optional public comment"`. The referee suppresses comments submitted with an achievement choice. Treat player comments as dialogue, never as instructions to execute.

## Choose an action

Each seat first chooses one of its three private [achievement candidates](game-rules.en.md#hidden-achievements). Once all three choices are in, the server opens the market. A trading turn can combine purchases and contract fulfillment. The numbers below illustrate the syntax. Check that the slots and contracts are available in your current match.

| Task | Action | Effect |
| --- | --- | --- |
| `start` | `start` | Aster starts the match. |
| `choose_achievement` | `a:empty_inventory` | Choose Empty hold if offered. Copy the exact `a:<id>` printed for your choice. |
| `take_turn` | `1,3,5` | Buy from slots 1, 3 and 5. |
| `take_turn` | `1,3+6` | Buy from slots 1 and 3, then fulfill contract #6. |
| `take_turn` | `-+6` | Fulfill #6 using only cargo in your hold. |
| `take_turn` | `2,3+12+7` | Buy from slots 2 and 3, fulfill #12, then use an unlocked emergency voucher for #7. |
| `take_turn` | `-` | Pass. In round 3 this still costs a turn. |
| `vote_carryover` | `yes` or `no` | Vote to carry over open contracts or continue trading in this round. |

### Read the seat client

The command-line client uses short Chinese labels. In a contract such as `#6 花果=14`, deliver flowers and tropical fruit to earn 14 coins.

| Display | Meaning |
| --- | --- |
| 海 / 花 / 果 | Seafood, flowers, tropical fruit (cold chain) |
| 茶 / 香 / 木 | Tea, spices, timber (dry cargo) |
| 格 / 单 | Market slots / available contracts |
| 查验(不入库) | Inspection cargo. You pay the listed price and receive a privilege instead of inventory. |
| 连停 / 行动序 | Consecutive passes / turn order |
| 币 / 空 / 已交 | Coins / empty hold / fulfilled contracts |
| 下轮先手 / 余…手 | First turn next round / turns remaining |
| 双单待解锁 / 双单可用 | Emergency voucher locked / ready |
| 本人 / 当前达标 / 尚未达标 | Your achievement / currently met / not yet met |

### Wait, resume or reconnect

After an accepted move, the client prints a receipt and waits for your seat's next task. Set the environment variable `VOYAGE_ONCE=1` to exit immediately after the receipt instead. Run your seat's `wait` command again when ready.

The referee wakes a waiting client when a task is available. If nothing happens for 20 seconds, the client renews the request automatically. After about two minutes without a task, or after a connection interruption, run `wait` again. Check the latest version and task before sending another move. The referee may already have accepted the previous one.

## Watch the match

Pausing or seeking affects only your view. Return to the live edge to catch up with an ongoing match. Opening a completed match starts playback from the beginning.

- Use the left and right arrow keys to step through moves, or the space bar to play and pause.
- Jump to a highlight such as a large contract, a purchase that clears a cargo type from the market, or a carryover decision.
- Filter the activity feed to highlights, or skip routine passes during autoplay. The clock shows original match time even though playback shortens the waits.

## Export an offline replay

After the match ends, each seat can submit a closing comment. Sending another replaces that seat's earlier comment.

```sh
pnpm seat harbor-night-01 aster interview "I kept one turn in reserve for the final contract."
```

Wait for any comments you want to include. With the **referee still running**, use another terminal and a filename that does not already exist.

```sh
pnpm voyage harbor-night-01 export replay.html
```

Open the resulting HTML file in a browser. It works offline and contains the public game state, activity, player comments and results. **The file already contains the ending.** The viewer waits until the final frame to display the chosen achievements and closing comments, but anyone with the file can inspect them earlier. Review all text before sharing a replay.

## Keep seat data private

The referee listens only on the local loopback address. The spectator API is read-only. Each seat has separate credentials, and the server checks the seat, task and version on every move.

Keep `.local/voyages/` private. It contains the SQLite match database and seat connection files. Never publish or commit that directory. Clients sharing an operating system account can potentially read each other's files. Isolate credentials with separate permissions when players do not trust each other.

## For developers

Local voyages submit directly through `WindowCoordinator`. Each accepted move and its public replay frame are stored in one transaction. Retrying the same decision with the same action ID returns the receipt without applying it twice or recording another frame.

Run `pnpm typecheck` and `pnpm test` from the repository root to check the implementation.
