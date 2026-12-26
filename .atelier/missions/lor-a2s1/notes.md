# Notes

## 26 December 2026: the two pre-cutover items are live, with the setting off

For the lead who takes items 3 to 7 once lor-ies9 is closed.

**Landed.** lor-nc5h (`scripts/export-cards.sh`) merged at `b27549b8` and
lor-8spr (`LOR_CARDS_READ_ONLY`) at `e543c24d`, each approved in one review
round with no findings. The live service was built and restarted on `e543c24d`.
The live env file has no `LOR_CARDS_READ_ONLY` line, so the setting is off.

**The export, on the live database.** `scripts/export-cards.sh > <file>`
printed 3 lines against a `count(*)` of 3, each with 24 keys, in `created_at`,
`id` order. The md5 of its output equalled the md5 Postgres gives for
`string_agg(row_to_json(c)::text, E'\n' order by created_at, id) || E'\n'` in a
UTC session. The file was deleted. Trust an export only when the script exits
0: a full disk can leave a partial file, with a non-zero exit.

**The setting, on the live service (off).** `lor card list` and `show` exit 0.
`lor card reopen` on an open card exits 0 and changes nothing. `lor card
reopen 00000000-0000-4000-8000-000000000000` answers `not-found` and exits 5.
The table's md5 was the same before and after the deploy and the checks.

**The setting, on the test server.** Off: `lor card add`, `show`, `settle` and
`reopen` round-trip. On (`LOR_CARDS_READ_ONLY=1 scripts/ui-server.sh`): `add`,
`settle` and a `reopen` of a made-up id each print
``lor: cards-moved: follow-up cards have moved from LoR to Atelier, and LoR no
longer changes them; use `atelier card` instead`` and exit 6, `list` and `show`
exit 0, and the test table is unchanged. Off again: the made-up id is
`not-found`, exit 5.

**Turning it on at the cutover.** Add the line `LOR_CARDS_READ_ONLY=1` to the
live env file and run `systemctl --user restart lor-web`. Confirm with the
made-up id above: exit 6 and `cards-moved` means on. To roll back, delete the
line or write `0`, and restart. An empty value (`LOR_CARDS_READ_ONLY=`) or any
other value stops LoR at boot. The test server reads the same env file, so
once the setting is on it refuses card writes too, unless started with
`LOR_CARDS_READ_ONLY=0 scripts/ui-server.sh`.

**While it is on**, any POST at or under `/api/v1/cards` answers 409, an
address that is no route included.

**The lead's ruling on lor-8spr.** Its last line asked for `pnpm test:db:fast`
to pass. One test fails on `main` without the change: `tests/db/voice.test.ts`,
"finds notes in any folder by remembered words" (lor-1rwj; commit `0ef713f8`
made the seeded agent page longer, and it now ranks first). The line was
reworded to leave that test out, because it has nothing to do with cards.
`pnpm test` can also time out in `tests/runner.test.ts` when the machine is
busy; it passes with `--testTimeout=30000`.

**Rows on 26 December 2026.** `follow_up_card` 3 (all open), `proposal` 120,
and 0 in `money_item`, `money_account`, `money_txn`, `tag` and `intent_tag`.

**Not done, on purpose.** The setting was not turned on in the live service.
No table was altered. Items 3 to 7 were not started. No test card was added to
the live table.

## 26 December 2026: the skill's card instructions became an item of their own (lor-pvb8)

The plan left `skill/SKILL.md` to lor-scul, after the cutover. That was too
late. The installed `lor` skill is a link to this repository's `skill/`
directory, so `skill/SKILL.md` on `main` is what every agent on the machine
reads, and its section "Leaving a card when you finish" teaches `lor card`.
Once the write setting is on, an agent following it would be refused. The
instructions have to change in the same minutes as the cutover.

So the lead split that part out of lor-scul into lor-pvb8, which nothing
blocks. It is taken to approval ahead of time and merged by the lead during
the cutover: `atelier merge lor-pvb8`, then `git push origin main`. The merge
updates the main checkout, which is the installed skill. lor-scul's record no
longer claims the skill. `mission.md` is unchanged: this is inside its Outcome.
