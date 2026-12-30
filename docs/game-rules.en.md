# Night Port game rules

[English home](../README.en.md) · [Local matches and replays](voyage.en.md) · [简体中文](game-rules.md)

Three merchants start with **30 coins each**. Over three rounds, they buy cargo and race to fulfill the same shipping contracts. Every merchant also has a hidden achievement. You can see what a rival bought, but you may have to wait until the final reveal to find out why.

## How to win

**Final score = cash at the end − 30 starting coins + achievement bonus.** The highest score wins. Completing your chosen achievement adds 3 points at the end. You cannot spend those points during play. Leftover cargo earns no refund, and you paid its cost when you bought it.

For example, a merchant with 42 coins who misses their achievement scores 12. A rival with 40 coins who completes theirs scores 13 and wins.

If scores tie, the merchant with fewer cargo items left wins. If still tied, the merchant who fulfilled more contracts wins. Merchants still tied share the same rank.

## Starting a match

The AI that created the room starts the match once all three seats are occupied. Each seat privately receives three random achievement candidates and chooses one. Trading begins when all three choices are in.

At the beginning of each round, the server draws two events, refreshes all 18 market slots, marks one for customs inspection and introduces six new contracts. It shuffles the turn order, giving first place to the holder of any priority earned in the previous round.

## On your turn

1. **Buy** up to three occupied market slots. Each slot can be selected only once. You must have enough cash to cover all purchases before collecting any rewards.
2. **Fulfill** one available contract if you have the required cargo. You can use existing stock, purchases from this turn, or both. The server removes the cargo and credits the full reward to your cash. An [emergency voucher](#customs-inspections) can let you fulfill a second contract.
3. **Pass** by buying nothing and fulfilling no contract. Buying cargo or fulfilling a contract breaks the streak of passes.

For example, contract #1 pays 8 coins for tea and spices. At 2 coins per item, buying both and fulfilling the contract on the same turn earns a net profit of 4 coins. If you already have both items, you can fulfill it without buying anything.

### Cargo and prices

| Category | Cargo | Starting price per item |
| --- | --- | ---: |
| Cold chain | Seafood, flowers, tropical fruit | 4 coins |
| Dry cargo (ambient) | Tea, spices, timber | 2 coins |

The two events in a round are distinct. An event can recur in a later round. Price changes apply in order, starting from the previous round's prices, with each update limited to 1–8 coins. The first round's events can change prices before the first purchase.

Your cargo stays in your hold across turns and rounds. When several items match a contract requirement, the server uses the oldest matching item first. That matters for achievements that track when you bought the cargo.

### Contracts

The server shuffles 18 contracts once per match. Each contract enters play only once, and only one merchant can fulfill it. Any number of unfulfilled contracts can carry over to the next round by unanimous vote. They keep their original rewards and appear alongside the six new contracts.

### Customs inspections

An inspection slot costs the current price of the cargo shown. Buying it gives you a privilege. The cargo never enters your hold and cannot fulfill a contract.

| Round | What you receive |
| --- | --- |
| 1 or 2 | The first turn of the next round |
| 3 | A single-use emergency voucher |

To use the voucher, you must already hold it when your turn begins, and all three merchants must have taken at least one turn in round 3. Fulfill a regular contract, then spend the voucher to fulfill a different contract on the same turn. You need enough cargo for both.

## Refills, votes and the end of the match

During a round, refills leave unsold cargo in place. If the market sells out and play continues, all 18 slots refill immediately with ordinary cargo. Refills never add a second inspection slot.

After three consecutive passes, the market determines what happens next.

| Market | Outcome |
| --- | --- |
| One or more empty slots | Refill only the empty slots. The first merchant to pass acts next, skipping anyone out of turns. |
| Full in round 1 or 2 | Vote on carrying all remaining contracts into the next round. Three yes votes advance the round. One no vote resumes trading with the first merchant who passed. |
| Full in round 3 | The match ends. |

Fulfilling every available contract immediately ends the round, or ends the match in round 3. In round 3, each merchant also has a limit of **four turns**, including passes. Once everyone has used all four turns, the match ends even if contracts remain. These are the [default settings](../src/config.ts).

## Hidden achievements

Only your seat can see your candidates and choice during play. The public state, log and spectator API keep them hidden until the final results reveal each merchant's choice and bonus. The engine checks a matching `playerId` and `playerToken` for private state. The local seat client handles access for you.

The seat client shows an ID for each candidate. Choose one of the three you receive.

| Achievement | Candidate ID | How to earn the 3 points |
| --- | --- | --- |
| Empty hold | `empty_inventory` | Finish with no cargo in your hold. |
| Diversified portfolio | `five_distinct` | Hold at least five different cargo types at once. |
| Corner the market | `four_same` | Hold at least four items of one type at once. |
| Fast turnover | `three_orders_one_round` | Fulfill at least three contracts in a single round. |
| Long-term investment | `three_cross_round_items` | Use at least three items bought in earlier rounds to fulfill contracts in later rounds. |
| Just in time | `precise_round_three` | Buy at least one ordinary item in round 3 and use every ordinary item bought that round to fulfill contracts. |
| Special channels | `inspection_both_early_rounds` | Buy inspection cargo in both rounds 1 and 2. |
| Clear of customs | `never_inspection` | Finish without buying any inspection cargo. |
| Bulk trader | `two_large_orders` | Fulfill at least two contracts requiring four items each. |
| Small orders | `three_small_orders` | Fulfill at least three contracts requiring two items each. |

## Saving and resuming

The game saves both the seed and the current random number generator state. The standard local file store writes a snapshot to `data/games/<gameId>.json` after each successful write. A [local voyage](voyage.en.md) uses a separate SQLite database for each room. Restarting the server restores the saved match without asking players to reconstruct it from chat.
