# Notes are Markdown files

Every LoR note is an ordinary Markdown file in one Git folder, the vault. Open and
save it in any editor, or let any agent change it; LoR shows the new text on its next
request. Postgres keeps an index of the files for search, links and history, and
LoR can rebuild that index from the folder.

Set `LOR_VAULT_DIR` to the folder's absolute path and restart. Empty keeps notes in
Postgres only.

## Where things are

| Page | File |
| --- | --- |
| `days/…`, `weeks/…` | `Journal/days/….md`, `Journal/weeks/….md` |
| every other page, `agent`, `me` and `messaging-rules` included | `Wiki/<slug>.md` |
| `briefs/…` and `inbox` | Postgres only: LoR writes the briefs, and the phone sends to the inbox |

Any `.md` file in those folders is a note, whatever its name: `Wiki/Trip Ideas.md` is
the page `trip-ideas`. Hidden files and links are skipped. The page's file is shown
under its title in Notes.

## Lines at the top

```md
---
title: Ada Example
person: Ada Example
digest: true
tags: [boats]
---
Likes boats.
```

- `title:` otherwise the title is the first heading, or the file name.
- `person:`, `org:`, `project:` or `goal:` (any kind LoR knows) says what the note is
  about, by name or id. LoR writes the id when two share a name, and the new name after a rename.
- `digest: true` loads the page into every agent run.

All are optional, and LoR leaves other lines as they are. Take a line out and it no longer
applies. If a program replaces the whole file without any lines, LoR puts back the ones for a
subject or `digest`, so an agent rewriting `agent.md` cannot drop it from its own instructions.

## Saving

- A save in LoR writes the file, then commits to Postgres. If the file changed since the
  text was read, the save is refused as `stale-base`, and Notes merges the two.
- A run of saves in an editor within ten minutes is one version in the history, by "the file editor".
- A renamed file keeps its history if its text is unchanged. A deleted one leaves LoR after
  a minute or two. Nothing is removed, and the job says why, if a note folder is missing, the
  repository is not on `main`, or more than half of the notes are gone at once.
- The `notes_git` job commits note files on `main` once they have been left alone for two
  minutes, and pushes. It touches only `Journal/days`, `Journal/weeks`, `Wiki` and the
  Notebook folder, and leaves anything else you have staged or changed alone.

## When something is wrong

`lor status` shows two jobs. `notes_files` names each file it cannot use and why: not
UTF-8 text, a name two files share, a person LoR does not know. The other files still
work. `notes_git` fails if the folder is not on `main` or a push is refused. If GitHub has
commits this machine lacks, pull them in the vault and the next run pushes.

## Recovery

An earlier text is in the page's history in Notes, and in Git: `git log -p -- Wiki/me.md`.
To rebuild everything, restore the folder from Git, restore the last nightly database
dump (`~/.local/share/life-on-rails/backup`) for what is not a note, and start LoR. Where
the two differ, the files win. LoR's own version history comes from the dump.
