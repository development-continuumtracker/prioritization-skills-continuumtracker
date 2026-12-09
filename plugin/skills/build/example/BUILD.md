<!-- Written by your coding agent with the Continuum build skill 0.5.3, template build@1, plan approved on 2026-12-04, analysis 2026-12-02T10:15:00.000Z. Local record of this build. -->
# Build of "Confirm shift swaps at once within manager rules"
> Built from the plan approved on 2026-12-04. You said "yes, build it".
> Started on 2026-12-05 in Git Bash. Code at git `c41a9e2`, and the plan was checked at `b52d0e9`. Your code changed since the plan was checked.
> 5 of 5 tasks done. Every check passed. One check by hand waits for you. Nothing is committed. The changes are in your working folder.

This record follows the build's stages in their order. It says exactly what changed in each file, so your coding agent can continue, check or undo the build from it.

## 1. Plan read
The build changes the rota swaps of one area of the app. Each ward gets its own swap rules. A swap that passes them is confirmed when it is asked for, and every other swap goes to the manager with the reason it was held. A held swap with no answer lapses after two days.

| Task | Title | Layers | Files | Depends on | Proves | State |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Store the swap rules of each ward | Data and storage, server, tests | `src/rota/swaps/swap-rules.ts` (new), `src/rota/swaps/swap-routes.ts`, `tests/rota/swaps.test.ts` | Nothing | AT5 | done |
| T2 | Let ward managers set the swap rules | Screens | `src/rota/swaps/swap-rules-panel.tsx` (new), `src/rota/swaps/approval-queue-page.tsx` | T1 | AT5 | done |
| T3 | Confirm routine swaps at once | Server, tests | `src/rota/swaps/request-swap.ts`, `tests/rota/swaps.test.ts` | T1 | AT1, AT3, AT6 | done |
| T4 | Show why a swap was held | Server, screens, tests | `src/rota/swaps/approval-queue.ts`, `src/rota/swaps/swap-status.tsx`, `src/rota/swaps/approval-queue-page.tsx`, `tests/rota/swaps.test.ts` | T3 | AT2, AT3 | done |
| T5 | Let held-back swaps lapse after two days | Server, tests | `src/rota/swaps/approval-queue.ts`, `tests/rota/swaps.test.ts` | T4 | AT4 | done |

The tasks run in the plan's order. Inside a task the implementer writes the saved data first, then the server, then the screens, then the tests.

## 2. Technical spec
Written by the build architect from the approved plan and your code, before the setup question. It adds nothing the plan does not ask for, and each part names the task steps it comes from. Each implementer gets the part of its own task.

### Code the plan cites
| The plan cites | Found | Now at | Task |
| --- | --- | --- | --- |
| `src/rota/swaps/request-swap.ts:12-58` `createSwapRequest` | Yes | Same lines | T3 |
| `src/rota/swaps/approval-queue.ts:20-48` `approveSwap` | Moved | Lines 24 to 52 | T4 |
| `src/rota/swaps/approval-queue.ts:70-96` `remindPendingSwaps` | Moved | Lines 74 to 100 | T5 |
| `src/rota/rules/working-time.ts:20-75` `checkOvertime` | Yes | Same lines | T3 |
| `src/rota/swaps/swap-routes.ts:10-34` `requireWardManager` | Yes | Same lines | T1 |
| `src/rota/swaps/swap-status.tsx:15-60` `SwapStatus` | Yes | Same lines | T4 |
| `src/rota/swaps/approval-queue-page.tsx:12-64` the queue page | Yes | Same lines | T2, T4 |
| `src/rota/notices.ts:5-40` `notifyStaff` | Yes | Same lines | T3, T5 |
| `tests/rota/swaps.test.ts:1-140` `makeWard` | Yes | Same lines | T1, T3, T4, T5 |

The moved lines are a new import block at the top of `approval-queue.ts`. The plan stays as it is.

### Your code's patterns the build follows
- `src/rota/store.ts:8-30` `rotaStore` keeps one JSON value per key, and every rota module saves through it. The rules are saved there too, so no table and no migration are needed.
- `src/rota/db.ts:4-22` `withTransaction` runs a callback in one transaction. T3 confirms a swap inside it.
- `src/rota/wards.ts:10-31` `getWard` returns a ward with its `pairs`, the role and grade pairs of its staff. The queue page already loads it.
- `src/http/errors.ts:6-18` `sendError` answers `{ error: { code, message } }`. The new routes answer their errors through it.
- Screens write their texts inline, as `approval-queue-page.tsx` does.

### Data and storage
**`src/rota/swaps/swap-rules.ts`, new file.** T1 steps 1, 2 and 4.

```ts
export type SwapPair = { role: string; grade: string };
export type WardSwapRules = {
  wardId: string;
  pairs: SwapPair[];
  savedBy: string | null;
  savedAt: string | null;
};
export async function getWardSwapRules(wardId: string): Promise<WardSwapRules>;
export async function saveWardSwapRules(wardId: string, pairs: SwapPair[], savedBy: string): Promise<WardSwapRules>;
export class UnknownRoleError extends Error { pair: SwapPair }
```

- Saved in `rotaStore` under the key `swap-rules:<wardId>`.
- `getWardSwapRules` returns `pairs: []` with `savedBy` and `savedAt` as `null` when the ward has no saved rules, so its swaps go to the manager as today.
- `saveWardSwapRules` replaces the whole list, drops a pair that is listed twice, and throws `UnknownRoleError` for the first pair that is not in `getWard(wardId).pairs`. Nothing is saved when it throws.

### Server
**`src/rota/swaps/swap-routes.ts`, changed.** T1 steps 3 and 4.

| Route | Guard | Body | Answer | Errors |
| --- | --- | --- | --- | --- |
| `GET /rota/wards/:wardId/swap-rules` | `requireWardManager` | None | 200 with `WardSwapRules` | 403 for anyone who does not manage the ward |
| `PUT /rota/wards/:wardId/swap-rules` | `requireWardManager` | `{ pairs: SwapPair[] }` | 200 with the saved `WardSwapRules` | 403 as above, and 422 `UNKNOWN_ROLE` with the pair from `UnknownRoleError` |

**`src/rota/swaps/request-swap.ts`, changed.** T3 steps 1 to 6.

```ts
export type HeldReason =
  | "role_not_allowed"
  | "shift_already_swapped"
  | "working_time"
  | "working_time_unreadable";
// SwapRecord gains
heldReason: HeldReason | null;   // null for every swap saved before this build
confirmedBy: "manager" | "rules" | null;
```

`createSwapRequest` in this order.
1. Read the ward's rules with `getWardSwapRules(shift.wardId)`. With no pairs, take today's path unchanged, so the swap is saved as `pending` with `heldReason: null`.
2. Inside `withTransaction`, check that both staff hold a role and grade pair of the rules. Otherwise the reason is `role_not_allowed`.
3. Check that the shift has no other `pending` or `confirmed` swap. Otherwise the reason is `shift_already_swapped`.
4. Run `checkOvertime` for both staff on their new shifts. A failed check gives `working_time`, and a check that throws because it can't read a person's hours gives `working_time_unreadable`.
5. When every check passes, save the swap as `confirmed` with `confirmedBy: "rules"` and move both shifts on the rota, in the same transaction.
6. When a check fails, save the swap as `pending` for the named manager, with `heldReason` set to the first check that failed.
7. After the transaction, and only for a confirmed swap, tell both staff with `notifyStaff` "Your swap on <date> is confirmed."

**`src/rota/swaps/approval-queue.ts`, changed.** T4 steps 2 and 3, T5 steps 1 to 3.
- `listPendingSwaps(wardId)` returns `heldReason` on each swap.
- `approveSwap(swapId, managerId)` refuses, before anything is saved, a swap whose shift already has a `confirmed` swap, with 409 `SHIFT_ALREADY_SWAPPED`, and a swap that has lapsed, with 409 `SWAP_LAPSED`.
- New `lapseHeldSwaps(now: Date)`. Every swap that is `pending`, has a `heldReason` and was asked for at least 48 hours before `now` becomes `lapsed`, and `notifyStaff` tells both staff "Your swap on <date> lapsed, because no manager answered within two days."
- `remindPendingSwaps` calls `lapseHeldSwaps` first, so a lapsed swap gets no reminder.

### Screens
**`src/rota/swaps/swap-rules-panel.tsx`, new file.** T2 steps 1 and 3.
- `export function SwapRulesPanel({ ward }: { ward: Ward })`.
- Reads the rules with the `GET` route and lists every pair of `ward.pairs` with one switch each, on when the pair is in the rules.
- A save button sends every pair that is on with the `PUT` route.
- When saving fails, the switches keep the user's choices and the page's existing `QueueError` message shows.

**`src/rota/swaps/approval-queue-page.tsx`, changed.** T2 step 2, T4 step 2.
- Shows `<SwapRulesPanel ward={ward} />` above the queue when `user.managesWard(ward.id)`.
- Shows `heldReasonText(swap.heldReason)` under the names of each held swap.

**`src/rota/swaps/swap-status.tsx`, changed.** T4 step 1.
- `SwapStatus` shows "Confirmed at once" for `confirmedBy: "rules"`, and the held reason for a held swap.
- New `heldReasonText(reason: HeldReason)`. The texts name only the rule, never a person's hours.

| `heldReason` | Text |
| --- | --- |
| `role_not_allowed` | Held, because your roles or grades are not in the ward's rules |
| `shift_already_swapped` | Held, because this shift already has a swap |
| `working_time` | Held, because the swap breaks an overtime or rest rule |
| `working_time_unreadable` | Held, because working time could not be checked |

### Tests
**`tests/rota/swaps.test.ts`, changed.** T1 step 5, T3 step 7, T4 step 4, T5 step 4. Every test uses the existing `makeWard` fixture.

| Test | Kind | Task | Proves |
| --- | --- | --- | --- |
| saves and reads the rules of a ward | Happy path | T1 | AT5 |
| reads an empty list for a ward with no rules | Edge case | T1 | None |
| refuses a role the ward does not have with UNKNOWN_ROLE | Error | T1 | None |
| answers 403 to a staff member on both rules routes | Error | T1 | None |
| applies saved rules to the next swap of the ward | Happy path | T3 | AT5 |
| confirms a day swap between the same role and grade | Happy path | T3 | AT1 |
| confirms a night swap that ends after midnight | Edge case | T3 | AT6 |
| keeps today's path for a ward with no rules | Edge case | T3 | None |
| holds a swap between different grades as role_not_allowed | Error | T3 | AT2 |
| holds a swap that breaks the rest rule as working_time | Error | T3 | AT2 |
| holds a swap as working_time_unreadable when hours can't be read | Error | T3 | AT2 |
| holds the second of two requests for one shift | Edge case | T3 | AT3 |
| shows the held reason in the queue | Happy path | T4 | AT2 |
| refuses to approve a second swap of one shift | Error | T4 | AT3 |
| lapses a held swap two days old and tells both staff | Happy path | T5 | AT4 |
| keeps a held swap one day old | Edge case | T5 | AT4 |
| refuses to approve a lapsed swap | Error | T5 | AT4 |

## 3. Setup
You said "yes, start" on 2026-12-05 to the eight files of the plan, the check `npm test -- swaps`, the whole test script `npm test` and the lint script `npm run lint`. No task changes a file the build never changes, so no task is left for you to change by hand.

## 4. Changes made
| File | Task | New or changed | Lines added | Lines removed |
| --- | --- | --- | --- | --- |
| `src/rota/swaps/swap-rules.ts` | T1 | New | 58 | 0 |
| `src/rota/swaps/swap-routes.ts` | T1 | Changed | 31 | 0 |
| `src/rota/swaps/swap-rules-panel.tsx` | T2 | New | 71 | 0 |
| `src/rota/swaps/approval-queue-page.tsx` | T2, T4 | Changed | 14 | 2 |
| `src/rota/swaps/request-swap.ts` | T3 | Changed | 54 | 11 |
| `src/rota/swaps/approval-queue.ts` | T4, T5 | Changed | 44 | 3 |
| `src/rota/swaps/swap-status.tsx` | T4 | Changed | 21 | 4 |
| `tests/rota/swaps.test.ts` | T1, T3, T4, T5 | Changed | 168 | 0 |

### Data and storage
- **`src/rota/swaps/swap-rules.ts`** (T1). `SwapPair` and `WardSwapRules` at lines 4 to 15, `getWardSwapRules` at 17 to 26, `saveWardSwapRules` at 28 to 52, `UnknownRoleError` at 54 to 58. As in the spec.

### Server
- **`src/rota/swaps/swap-routes.ts`** (T1). The `GET` route at lines 36 to 44 and the `PUT` route at 46 to 66, both behind `requireWardManager`. `UnknownRoleError` becomes 422 `UNKNOWN_ROLE` through `sendError` at lines 58 to 63. As in the spec.
- **`src/rota/swaps/request-swap.ts`** (T3). `HeldReason` and the two new `SwapRecord` fields at lines 4 to 15. `createSwapRequest` at lines 17 to 104, with today's path for a ward with no rules at 24 to 34 and the rule path inside `withTransaction` at 36 to 92. Differs from the spec in one place, after fix round 1. The `checkOvertime` call at lines 63 to 68 now passes the shift's start and end, so a night shift that ends after midnight is checked against the day it starts. The review fix R2 moved `notifyStaff` after the transaction, to lines 96 to 101.
- **`src/rota/swaps/approval-queue.ts`** (T4, T5). `listPendingSwaps` returns `heldReason` at line 18. `approveSwap` at lines 24 to 63 refuses at lines 27 to 40, before the save at line 54, after the review fix R1. `remindPendingSwaps` calls `lapseHeldSwaps` at line 77, and `lapseHeldSwaps` is at lines 106 to 133.

### Screens
- **`src/rota/swaps/swap-rules-panel.tsx`** (T2). `SwapRulesPanel` at lines 8 to 71. The switches at lines 38 to 52, the save at 54 to 66 with the button text "Save rules" at line 63 (the finishing touch below), and the existing `QueueError` on a failed save at line 68.
- **`src/rota/swaps/approval-queue-page.tsx`** (T2, T4). `SwapRulesPanel` for ward managers at lines 20 to 23 (T2), and the held reason under each held swap at lines 48 to 51 (T4).
- **`src/rota/swaps/swap-status.tsx`** (T4). "Confirmed at once" at lines 22 to 25, the held reason at 27 to 30, and `heldReasonText` at 62 to 79. The lint fix removed the unused import of `formatHours` from line 3.

### Tests
- **`tests/rota/swaps.test.ts`** (T1, T3, T4, T5). The 17 tests of the spec at lines 142 to 308, in the spec's order.

## 5. Checks by hand
- [x] T2. Open the queue page as a ward manager, save the rules, then ask for a swap as a staff member of that ward. Done on 2026-12-05. You found the save button unclear, which became the finishing touch below, and the check passed after it.
- [ ] AT5. Save the ward's rules in the rules panel, then ask for the next swap in that ward and see the new rules decide it. Waits for you.

## 6. Tests
Each check ran only after your yes for that one run.

| Check | For | Round | Your answer | Result |
| --- | --- | --- | --- | --- |
| `npm test -- swaps` | T1 | 1 | "yes" | Passed |
| `npm test -- swaps` | T3 | 1 | "yes" | Failed, 1 test |
| `npm test -- swaps` | T3 | 2, after fix round 1 | "yes, run it again" | Passed |
| `npm test -- swaps` | T4 | 1 | "yes" | Passed |
| `npm test -- swaps` | T5 | 1 | "yes" | Passed |
| `npm test -- swaps` | AT1 | 1 | "yes" | Passed |
| `npm test -- swaps` | AT2 | 1 | "yes" | Passed |
| `npm test -- swaps` | AT3 | 1 | "ok" | Passed |
| `npm test -- swaps` | AT4 | 1 | "ok" | Passed |
| `npm test -- swaps` | AT5 | 1 | "yes" | Passed, and the part by hand waits for you |
| `npm test -- swaps` | AT6 | 1 | "yes" | Passed |
| `npm test` | Your existing tests | 1 | "yes" | Passed, 212 tests |

**T3, round 1.** The test "confirms a night swap that ends after midnight" failed, because `checkOvertime` counted a shift that ends after midnight on the wrong day and held the swap as `working_time`. Fix round 1 changed only `src/rota/swaps/request-swap.ts`, lines 63 to 68.

## 7. Review
The build reviewer read every changed file against the plan and your code. Each finding inside the plan's files was fixed, and the task's check ran again after your yes.

| ID | Severity | Task | Finding | What happened |
| --- | --- | --- | --- | --- |
| R1 | high | T4 | `approveSwap` checked for a confirmed swap of the shift after it saved, so a refused approval was still saved | Fixed in T4's code, the refusals moved before the save. Recorded in T5's copies, because T5 is the last task that changes `approval-queue.ts`. `npm test -- swaps` passed after your "yes" |
| R2 | medium | T3 | `notifyStaff` ran inside the transaction, so a failed notice rolled back a confirmed swap | Fixed in T3, the notice runs after the transaction, as in the spec. `npm test -- swaps` passed after your "yes" |
| R3 | low | T1 | `saveWardSwapRules` keeps no history of the rules it replaces | Left as it is, because the plan asks for no history |

## 8. Lint
| Check | Round | Your answer | Result |
| --- | --- | --- | --- |
| `npm run lint` | 1 | "go ahead" | 1 finding. `formatHours` is imported and never used in `src/rota/swaps/swap-status.tsx` line 3 |
| `npm run lint` | 2, after the fix | "yes" | Passed with no findings |

The implementer removed the import in T4, and `npm test -- swaps` passed again after your "yes". The build never runs a lint command that fixes files by itself.

## Feedback during the build
### Finishing touches
- Finishing touch in T2. The save button in the rules panel says "Save rules" instead of "Save".

### Pushed back
- You asked for a daily digest of every swap for ward managers. This is more than a finishing touch, because the plan puts the digest in Out of scope. The small audit in Continuum Tracker found the approved direction backed by E:Q13 and E:Q14, and no customer evidence that asks for a digest. To get this change, change the plan with `/continuum:enhance`, in the chat, in FEEDBACK.md or by editing PLAN.md, and approve it again. Then run `/continuum:build` again. It keeps the done tasks that did not change, builds only the changed and new tasks, and offers to undo the removed ones. You can also make a small change directly in the code after the build. The build stays as it is.

### Questions answered during the build
| Question | Answer | How it was settled | Evidence | Label |
| --- | --- | --- | --- | --- |
| Should a night swap the rules confirm also tell the day manager? (asked by your build agent) | No, the day manager sees it on the rota, as today | Settled from Continuum Tracker data | L3 | ![One-off](badges/one-off.svg) |

### Looked up in Continuum Tracker
Read by your coding agent through Continuum Tracker during the build, not checked by the analysis.

| ID | What | App ID | Date | Excerpt | Label |
| --- | --- | --- | --- | --- | --- |
| L3 | A customer quote from a search of your evidence | `d4e2b7c1` | 2026-12-05 | "the day manager only sees the night swaps on the rota in the morning" | ![One-off](badges/one-off.svg) |

## New dependencies to install by hand
None.

## Undo
Every task can be undone from the copies in the build folder, as long as nobody changed its files since and no later task changed the same files. Ask me to undo a task by its number.

- Before anything is put back, I list the files and ask once. Nothing is undone by itself.
- An undo puts each file back as it was before the task and removes the files the task created, for example `src/rota/swaps/swap-rules.ts` for T1. Your other changes stay.
- Tasks that share a file are undone from the last one back. For example, T3, T4 and T5 all changed `tests/rota/swaps.test.ts`, so T3 can be undone only after T5 and T4.
- A fix made after the tasks is kept in the copies of the last task that changes its file. Undoing T5 also takes back the review fix R1 in `approval-queue.ts`.
- A file you changed after its task is never overwritten. I show it and stop.
