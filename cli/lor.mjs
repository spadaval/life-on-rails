#!/usr/bin/env node
// lor: a thin client for Life on Rails' /api/v1. No dependencies; runs on any
// recent Node. Installed as ~/.local/bin/lor (a symlink to this file).
//
// Only that symlink reaches the real LoR. Run as a file (`node cli/lor.mjs`), which is
// how a checkout's copy is tried out, it wants a server named in the environment and
// refuses lor-web's (lor-y8lw): a worktree's test command once made a goal in the real one.
//
// stdout is data only (JSON, or markdown with --md); diagnostics go to stderr.
// Exit codes: 0 ok, 2 usage, 3 empty result, 4 auth, 5 not found,
//             6 refused by a write rule, 8 server unavailable, 1 anything else.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const HELP = `lor — Life on Rails memory for the agent

orientation
  lor context [--task <id>] [--md]        the digest; run first in every session
  lor status                              job and sensor health
  lor changes --since <rfc3339|24h|7d>    what arrived or changed after that time
  lor mail pending                        mail waiting for the agent, once the burst is quiet
  lor mail begin <gmail_id>...             runner registers its batch before launching
  lor mail done <observation_id>...        acknowledge only handled arrivals
  lor mail retry <observation_id> --note "why safe"   release a held effect after inspection

read
  lor search <query> [--in page,entity,intent,obs] [--from <t>] [--to <t>] [--limit N]
  lor page search <query> [--limit N]
  lor page read <slug> [--version N] [--md]
  lor page history <slug>
  lor entity show <id|name|email|phone>
  lor people [<search>] [--overdue | --birthdays [--days N] | --groups | --all] [--limit N]
  lor day [<YYYY-MM-DD>]
  lor graph [--waiting]                   goals and projects with their hours this week, habits, metrics, tasks
  lor intent show <id>
  lor intent history <id>   four weeks of a goal, project or habit: hours, sources, sessions, logs
  lor intent set <id> [--last-change "..."|off] [--next-step "..."|off]   a project's card: what last changed, the one next step
  lor places                              named places, and places the phone keeps visiting that have no name
  lor apps [--days N]                     which phone apps took the time, and what each is labelled as
  lor rules                               which app, calendar title, or place stands for which goal

  lor work list [--all]                    prioritized queue, decisions and outcomes
  lor work capture --source THREAD --key stable-slug --title T --why W [--project P] [--link t3-thread://...]
    [--state proposed|needs_you|ready|later] [--priority high|normal|low] [--basis requested|verification|investigation]
  lor work begin ID --version N             worker accepts one reservation
  lor work finish ID "result" | lor work ask ID "question"
  lor work interrupted ID "reason" --version N   confirmed stopped run only
  lor card add --kind decide|look|warning --subject "..." [--body "..." | --body-file <path> | -] [--link "Label=url"]...
    [--project <name>] [--root <path>] [--no-thread] [--key <key>]
                                          leave Sumeet a card in the T3 sidebar, so this thread can be settled; the same
                                          command run twice makes one card; --no-thread: replies start a new thread
  lor card list [--all] [--replied]       open cards; --all adds settled ones, --replied shows every card he answered
  lor card show <id>
  lor card settle|reopen <id>
  lor message "text" [--whatsapp]           deliver to LoR, or explicitly to WhatsApp
  lor task flag <id> "<why it needs Sumeet>" [--quiet]   Needs you on Today, and one LoR inbox message
                                          --quiet: no message (the brief already says it); also with intent create --flag
  lor task unflag <id>                    off Needs you; the task stays
  lor wall                                the one thing the wall display shows on Today, and any pin
  lor wall pin "<text>" [--why "..."] [--until <HH:MM|t>]   put this there instead, until then or until unpinned
  lor wall unpin                          back to the automatic choice
  lor done <task_id> [--memo "..."]
  lor place add "<name>" --at <lat>,<lon> [--radius <m>] [--intent <id>]
  lor rule add (--app <package> | --title <regex> | --place <name>) --intent <id>
  lor rule delete <rule_id>

reconstruction (the nightly run)
  lor reconstruct pending                 the days to reconstruct tonight: the last seven, and older days whose evidence changed
  lor reconstruct <date> --base <revision>   make the day's inferred time match the slices on stdin (or --file)
                                          a JSON array of {t_start, t_end, intent_id, source, reason, evidence: [
                                            {kind: "t3_message", thread, message, at} | {kind: "observation", id}
                                            | {kind: "block", id} (a phone, place or calendar block in lor day)]};
                                          <revision> is the one \`lor day <date>\` printed; [] withdraws the day's inferences

the owner's evidence (only when the owner asks in the current thread)
  lor timer start|stop|pause|resume [--intent <id>] [--title "..."]
  lor recategorize <block_id> <intent_id>   label a block; it counts toward that intent at once
  lor habit <intent_id> [--date <date>]
  lor metric <intent_id> <value> [--date <date>]
  lor time exclude <from> <to> [--note "..."]   leave that time unknown: reconstruction never counts it
  lor time release <exclusion_id>         let reconstruction use it again (its days are redone next run)

A body comes from stdin, or from --file <path>.
--thread defaults to LOR_THREAD, then to T3CODE_THREAD_ID (set in every T3 thread).
In a mail run, message, task flag and intent create require --mail <gmail_id>.
`;

const BOOLEAN_FLAGS = new Set(["whatsapp", "md", "history", "append", "dry-run", "all", "waiting", "help", "overdue", "birthdays", "groups", "quiet", "replied", "no-thread"]);
const REPEATABLE_FLAGS = new Set(["email", "alias", "unalias", "id", "link"]);

class Usage extends Error {}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--") || arg === "--") {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    let value;
    if (BOOLEAN_FLAGS.has(name)) value = true;
    else if (eq !== -1) value = arg.slice(eq + 1);
    else {
      value = argv[++i];
      if (value === undefined) throw new Usage(`--${name} needs a value`);
    }
    if (REPEATABLE_FLAGS.has(name)) (flags[name] ??= []).push(value);
    else flags[name] = value;
  }
  return { positionals, flags };
}

function loadConfig() {
  const file = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");
  const fromFile = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !line.trim().startsWith("#")) fromFile[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
  const get = (k) => process.env[k] ?? fromFile[k] ?? "";
  return {
    token: get("LOR_AGENT_TOKEN"),
    port: get("LOR_PORT") || "3847",
    url: get("LOR_URL"),
    // Whether this call's own environment names the server, and the ports lor-web holds.
    named: Boolean(process.env.LOR_PORT || process.env.LOR_URL),
    // As numbers, the way scripts/serve.mjs reads them: "04000" listens on 4000.
    realPorts: [3847, 3848, Number(fromFile.LOR_PORT), Number(fromFile.LOR_SERVE_PORT)].filter(Boolean),
  };
}

/**
 * Why this call may not go to `base`, or null. The installed `lor` is a symlink and goes anywhere.
 * This file run by its own path is a checkout's copy under test: it reaches a server only when the
 * environment names one, and never on one of lor-web's ports, which hold the owner's real data.
 * The port alone decides: a host has too many spellings (localhost., [::ffff:127.0.0.1], a tailnet name).
 */
function refusal(config, base) {
  if (lstatSync(process.argv[1]).isSymbolicLink()) return null;
  const how = "For the test server: LOR_PORT=3857 node cli/lor.mjs ... (the verify skill's `up` starts it). For the real LoR: the installed `lor`.";
  if (!config.named) return `cli/lor.mjs run as a file has no default server, so that a test command cannot write to the real LoR. ${how}`;
  const url = new URL(base);
  // A URL drops its scheme's default port, so http://host is port 80.
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  if (config.realPorts.includes(port)) return `${base} is on a port of lor-web, with the owner's real data, and cli/lor.mjs run as a file does not go there. ${how}`;
  return null;
}

function readBody(flags) {
  if (typeof flags.file === "string") return readFileSync(flags.file, "utf8");
  if (process.stdin.isTTY) throw new Usage("this command reads a body from stdin (or --file <path>)");
  return readFileSync(0, "utf8");
}

/** The text of `lor message` and `lor log`: the words given, or stdin when they are a lone "-". Never a bare "-", never nothing. */
function readText(words, flags) {
  if (words.length === 1 && words[0] === "-") {
    const text = readBody(flags).trim();
    if (!text) throw new Usage('"-" reads the text from stdin, and stdin was empty');
    return text;
  }
  return need(words.join(" "), '"<text>"');
}

const int = (value, name) => {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n)) throw new Usage(`--${name} must be a whole number`);
  return n;
};

const num = (value, name) => {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Usage(`--${name} must be a number`);
  return n;
};

/** "24h", "90m", "7d" → an RFC 3339 time that long ago; anything else passes through. */
function sinceTime(value) {
  const m = /^(\d+)([mhd])$/.exec(value);
  if (!m) return value;
  const ms = Number(m[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2]];
  return new Date(Date.now() - ms).toISOString();
}

const need = (value, what) => {
  if (value === undefined || value === "" || value === true) throw new Usage(`missing ${what}`);
  return value;
};

/**
 * The project's checkout: the Git top level of the working directory, or null outside Git. In a linked
 * worktree, where most T3 threads run, it is the main checkout, which is the path T3 knows the project by.
 */
function projectRoot() {
  try {
    const out = execFileSync("git", ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const [top, gitDir, common] = out.trimEnd().split("\n");
    return gitDir !== common && path.basename(common) === ".git" ? path.dirname(common) : top;
  } catch {
    return null;
  }
}

/** The body of `lor card add`: --body, --body-file, stdin for a lone "-" (as in lor message), or empty. */
function cardBody(rest, flags) {
  const stdin = flags.body === "-" || (rest.length === 1 && rest[0] === "-");
  if (rest.length > 0 && !(rest.length === 1 && rest[0] === "-")) throw new Usage(`card add takes no text of its own (got "${rest.join(" ")}"); use --body "..."`);
  const given = [stdin, flags.body !== undefined && flags.body !== "-", flags["body-file"] !== undefined].filter(Boolean).length;
  if (given > 1) throw new Usage("give one of --body, --body-file or -");
  if (stdin) return readText(["-"], {});
  if (flags["body-file"] !== undefined) return readFileSync(flags["body-file"], "utf8");
  return flags.body ?? "";
}

function newCard(rest, flags, thread) {
  const kind = need(flags.kind, "--kind decide|look|warning");
  const subject = need(flags.subject, "--subject").trim();
  const body = cardBody(rest, flags);
  const checkout = projectRoot();
  const root = flags.root === undefined ? checkout : path.resolve(flags.root);
  const environment = process.env.T3CODE_ENVIRONMENT_ID || undefined;
  const hash = createHash("sha256").update(JSON.stringify([kind, subject, body])).digest("hex").slice(0, 16);
  return {
    kind,
    subject,
    body,
    links: (flags.link ?? []).map((pair) => {
      const i = pair.indexOf("=");
      if (i < 1 || i === pair.length - 1) throw new Usage('--link takes "Label=url", for example "Draft=https://example.com/draft"');
      return { label: pair.slice(0, i), url: pair.slice(i + 1) };
    }),
    project: {
      name: flags.project ?? (root ? path.basename(root) : need(undefined, "--project <name> (this directory is not in a Git checkout)")),
      root: root ?? undefined,
      t3_environment_id: environment,
      // T3 sets this for the thread's own project, so it does not go with another checkout.
      t3_project_id: (root === checkout && process.env.T3CODE_PROJECT_ID) || undefined,
    },
    thread: flags["no-thread"] ? undefined : { id: thread, t3_environment_id: environment },
    origin_key: flags.key ?? `agent:${thread}:${hash}`,
    source: "agent",
    created_by: thread,
  };
}

const cardLine = (c) => {
  const snoozed = c.snoozed_until && new Date(c.snoozed_until) > new Date() ? `, snoozed until ${c.snoozed_until}` : "";
  const reply = c.reply ? `\n  - Reply (${c.reply.delivered_at ? "delivered" : "not delivered"}): ${c.reply.text.trim().replace(/\n/g, "\n    ")}` : "";
  return `- **${c.kind}** ${c.subject} (${c.project.name}, ${c.state}${snoozed}; ${c.id})${reply}`;
};
const cardListMarkdown = ({ cards }) => (cards.length ? `${cards.map(cardLine).join("\n")}\n` : "No cards.\n");
const cardMarkdown = ({ card }) =>
  [`# ${card.subject}`, cardLine(card), card.body.trim(), card.links.map((l) => `- ${l.label}: ${l.url}`).join("\n")].filter(Boolean).join("\n\n") + "\n";

/** Turn a command line into one HTTP call. */
function plan(positionals, flags) {
  const [a, b, c, d] = positionals;
  const thread = flags.thread ?? process.env.LOR_THREAD ?? process.env.T3CODE_THREAD_ID;
  const write = (body) => ({ ...body, thread, ...(flags.mail === undefined ? {} : { mail_id: flags.mail }) });
  const q = (params) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== false) sp.set(k, v === true ? "1" : String(v));
    const s = sp.toString();
    return s ? `?${s}` : "";
  };
  const slugPath = (slug) => need(slug, "<slug>").split("/").map(encodeURIComponent).join("/");

  switch (a) {
    case "context":
      return { method: "GET", path: `/context${q({ task: flags.task })}`, md: true };
    case "status":
      return { method: "GET", path: "/status" };
    case "places":
      return { method: "GET", path: "/places" };
    case "apps":
      return { method: "GET", path: `/apps${q({ days: int(flags.days, "days") })}` };
    case "rules":
      return { method: "GET", path: "/rules" };
    case "place":
      if (b === "add") {
        const at = need(flags.at, "--at <lat>,<lon>").split(",").map(Number);
        if (at.length !== 2 || at.some((n) => !Number.isFinite(n))) throw new Usage("--at must be <lat>,<lon>");
        return {
          method: "POST",
          path: "/places",
          body: write({ name: need(c, '"<name>"'), lat: at[0], lon: at[1], radius_m: num(flags.radius, "radius"), intent_id: flags.intent }),
        };
      }
      break;
    case "rule":
      if (b === "add") return { method: "POST", path: "/rules", body: write({ app: flags.app, title: flags.title, place: flags.place, intent_id: need(flags.intent, "--intent") }) };
      if (b === "delete") return { method: "DELETE", path: `/rules/${need(c, "<rule_id>")}`, body: write({}) };
      break;
    case "message":
      if (b === "history") {
        return {
          method: "GET",
          path: `/messages${q({ since: flags.since ? sinceTime(flags.since) : undefined, q: flags.search, around: flags.around, limit: int(flags.limit, "limit") })}`,
        };
      }
      return {
        method: "POST",
        path: "/messages",
        body: write({
          text: readText(positionals.slice(1), flags),
          attach: flags.attach ? path.resolve(flags.attach) : undefined,
          intent_id: flags.intent,
          whatsapp: flags.whatsapp,
        }),
      };
    case "mail":
      if (b === "pending") return { method: "GET", path: "/mail/pending" };
      if (b === "notify-held") return { method: "POST", path: "/mail/notify-held", body: write({}) };
      if (b === "begin") {
        need(c, "<gmail_id>...");
        return { method: "POST", path: "/mail/begin", body: write({ gmail_ids: positionals.slice(2) }) };
      }
      if (b === "retry") return { method: "POST", path: "/mail/retry", body: write({ observation_id: need(c, "<observation_id>"), note: need(flags.note, "--note <why replay is safe>") }) };
      if (b === "done") {
        need(c, "<observation_id>...");
        return { method: "POST", path: "/mail/done", body: write({ observation_ids: positionals.slice(2) }) };
      }
      break;
    case "changes":
      return { method: "GET", path: `/changes${q({ since: sinceTime(need(flags.since, "--since")) })}` };
    case "search":
      return {
        method: "GET",
        path: `/search${q({ q: need(positionals.slice(1).join(" "), "<query>"), in: flags.in, from: flags.from, to: flags.to, limit: int(flags.limit, "limit") })}`,
      };
    case "day":
      return { method: "GET", path: `/day${q({ date: b })}`, md: true };
    case "log":
      return { method: "POST", path: "/log", body: write({ text: readText(positionals.slice(1), flags), intent_id: flags.intent }) };

    case "page":
      switch (b) {
        case "search":
          return { method: "GET", path: `/pages${q({ q: need(positionals.slice(2).join(" "), "<query>"), limit: int(flags.limit, "limit") })}` };
        case "read":
          return { method: "GET", path: `/pages/${slugPath(c)}${q({ version: int(flags.version, "version"), history: flags.history })}`, md: true };
        case "history":
          return { method: "GET", path: `/pages/${slugPath(c)}${q({ history: true })}` };
        case "create":
          return {
            method: "POST",
            path: "/pages",
            body: write({ slug: need(c, "<slug>"), title: need(flags.title, "--title"), body: readBody(flags), entity_id: flags.entity, intent_id: flags.intent, note: flags.note }),
          };
        case "update": {
          const body = { base: int(flags.base, "base"), title: flags.title, note: flags.note, dry_run: flags["dry-run"] === true };
          if (flags.find !== undefined) Object.assign(body, { find: flags.find, replace: need(flags.replace, "--replace") });
          else if (flags.append) Object.assign(body, { append: readBody(flags) });
          else if (flags.title === undefined || !process.stdin.isTTY || flags.file) Object.assign(body, { body: readBody(flags) });
          return { method: "PUT", path: `/pages/${slugPath(c)}`, body: write(body) };
        }
      }
      break;

    case "entity":
      switch (b) {
        case "upsert":
          return {
            method: "POST",
            path: "/entities",
            body: write({
              kind: need(flags.kind, "--kind"),
              name: need(flags.name, "--name"),
              emails: flags.email,
              aliases: flags.alias,
              identifiers: (flags.id ?? []).map((pair) => {
                const i = pair.indexOf(":");
                if (i < 1) throw new Usage("--id takes kind:value, for example domain:example.com");
                return { kind: pair.slice(0, i), value: pair.slice(i + 1) };
              }),
            }),
          };
        case "show":
          return { method: "GET", path: `/entities/${encodeURIComponent(need(positionals.slice(2).join(" "), "<id|name|email>"))}` };
        case "set": {
          const onOff = (v, name) => {
            if (v === undefined) return undefined;
            if (v === "on") return true;
            if (v === "off") return false;
            throw new Usage(`--${name} takes on or off`);
          };
          const kit = flags["keep-in-touch"];
          const bday = flags.birthday;
          return {
            method: "POST",
            path: `/entities/${encodeURIComponent(need(c, "<id|name|email>"))}`,
            body: write({
              keep_in_touch_days: kit === undefined || kit === "off" ? undefined : int(kit, "keep-in-touch"),
              clear_keep_in_touch: kit === "off" || undefined,
              birthday: bday === undefined || bday === "off" ? undefined : bday,
              clear_birthday: bday === "off" || undefined,
              priority: onOff(flags.priority, "priority"),
              name: flags.name,
              add_aliases: flags.alias,
              remove_aliases: flags.unalias,
            }),
          };
        }
        case "merge":
          return {
            method: "POST",
            path: `/entities/${encodeURIComponent(need(c, "<keep>"))}/merge`,
            body: write({ from: need(d, "<merge-in>") }),
          };
      }
      break;

    case "people": {
      const filter = flags.overdue ? "overdue" : flags.birthdays ? "birthdays" : flags.groups ? "groups" : flags.all ? "all" : undefined;
      return { method: "GET", path: `/people${q({ filter, q: positionals.slice(1).join(" ") || undefined, days: flags.days, limit: int(flags.limit, "limit") })}`, md: true };
    }

    case "wall":
      switch (b) {
        case undefined:
          return { method: "GET", path: "/wall" };
        case "pin":
          return { method: "POST", path: "/wall/pin", body: write({ text: need(c, "<text>"), why: flags.why, until: flags.until }) };
        case "unpin":
          return { method: "POST", path: "/wall/unpin", body: write({}) };
      }
      break;
    case "graph":
      return { method: "GET", path: `/graph${q({ waiting: flags.waiting })}`, md: true };
    case "intent":
      switch (b) {
        case "show":
          return { method: "GET", path: `/intents/${need(c, "<id>")}` };
        case "history":
          return { method: "GET", path: `/intents/${need(c, "<id>")}/history`, md: true };
        case "status":
          return { method: "POST", path: `/intents/${need(c, "<id>")}/status`, body: write({ status: need(d, "active|paused|later|archived") }) };
        case "short": {
          const t = need(d, "<few words>|off");
          return { method: "POST", path: `/intents/${need(c, "<id>")}/short`, body: write({ short_title: t === "off" ? null : t }) };
        }
        case "set": {
          const said = (v) => (v === undefined ? undefined : v === "off" || v === "" ? null : v);
          if (flags["last-change"] === undefined && flags["next-step"] === undefined) throw new Usage('intent set needs --last-change "..." or --next-step "..." (off clears one)');
          return { method: "POST", path: `/intents/${need(c, "<id>")}/set`, body: write({ last_change: said(flags["last-change"]), next_step: said(flags["next-step"]) }) };
        }
        case "due": {
          const t = need(d, "<t>|off");
          return { method: "POST", path: `/intents/${need(c, "<id>")}/due`, body: write({ due_at: t === "off" ? null : t }) };
        }
        case "create":
          return {
            method: "POST",
            path: "/intents",
            body: write({
              type: need(flags.type, "--type"),
              title: need(flags.title, "--title"),
              description: flags.description,
              parent_id: flags.parent,
              due_at: flags.due,
              waiting_on_entity_id: flags["waiting-on"],
              assignee: flags.assign,
              weight: num(flags.weight, "weight"),
              weekly_hour_target: num(flags.hours, "hours"),
              frequency: int(flags.frequency, "frequency"),
              frequency_horizon: flags.per,
              estimate_hours: num(flags.estimate, "estimate"),
              flag: flags.flag,
              quiet: flags.quiet,
            }),
          };
      }
      break;
    case "link":
      return {
        method: "POST",
        path: "/links",
        body: write({ from_id: need(flags.from, "--from"), to_id: need(flags.to, "--to"), kind: need(flags.kind, "--kind"), weight: num(flags.weight, "weight") }),
      };
    case "unlink":
      return {
        method: "POST",
        path: "/links/remove",
        body: write({ from_id: need(flags.from, "--from"), to_id: need(flags.to, "--to"), kind: need(flags.kind, "--kind") }),
      };
    case "work":
      if (b === "list") return { method:"GET", path: `/work${q({all:flags.all})}` };
      if (b === "capture") return {method:"POST",path:"/work/capture",body:write({
        title: flags.title, why: flags.why, key:flags.key, source_thread:flags.source,
        source_link:flags.link?.at(-1), project:flags.project, state:flags.state, priority:flags.priority, basis:flags.basis,
      })};
      if (b === "reserve") return {method:"POST",path:"/work/reserve",body:write({})};
      if (b === "begin") return {method:"POST",path:"/work/begin",body:write({id:c, version:int(flags.version,"version")})};
      if (["finish","ask","interrupted"].includes(b)) return {method:"POST",path:"/work/report",
        body:write({id:c,action:b,text:readText(positionals.slice(3),flags),version:int(flags.version,"version")})};
      if (b === "next") return { method: "GET", path: "/work/next" };
      if (b === "claim") return { method: "POST", path: `/intents/${need(c, "<id>")}/claim`, body: write({}) };
      break;
    case "card":
      switch (b) {
        case "add":
          return { method: "POST", path: "/cards", writer: thread, body: thread && newCard(positionals.slice(2), flags, thread) };
        case "list":
          // A delivered reply settles its card, so asking for replies has to include settled cards.
          return { method: "GET", path: `/cards${q({ state: flags.all || flags.replied ? "all" : undefined, replied: flags.replied })}`, md: cardListMarkdown };
        case "show":
          return { method: "GET", path: `/cards/${encodeURIComponent(need(c, "<id>"))}`, md: cardMarkdown };
        case "settle":
        case "reopen":
          return { method: "POST", path: `/cards/${encodeURIComponent(need(c, "<id>"))}/state`, body: write({ state: b === "settle" ? "settled" : "open" }) };
      }
      break;
    case "task":
      if (b === "unflag") return { method: "POST", path: `/intents/${need(c, "<id>")}/unflag`, body: write({}) };
      if (b === "queue") return { method: "POST", path: `/intents/${need(c, "<id>")}/queue`, body: write({}) };
      if (b === "assign") return { method: "POST", path: `/intents/${need(c, "<id>")}/assign`, body: write({ assignee: need(d, "owner|agent") }) };
      if (b === "flag") return { method: "POST", path: `/intents/${need(c, "<id>")}/flag`, body: write({ note: need(positionals.slice(3).join(" "), '"<why it needs Sumeet>"'), quiet: flags.quiet }) };
      break;
    case "done":
      return { method: "POST", path: `/intents/${need(b, "<task_id>")}/done`, body: write({ memo: flags.memo }) };
    case "habit":
      return { method: "POST", path: `/intents/${need(b, "<intent_id>")}/habit`, body: write({ date: flags.date, memo: flags.memo }) };
    case "metric":
      return { method: "POST", path: `/intents/${need(b, "<intent_id>")}/metric`, body: write({ value: num(need(c, "<value>"), "value"), date: flags.date, memo: flags.memo }) };

    case "timer":
      if (["start", "stop", "pause", "resume"].includes(b)) {
        return { method: "POST", path: `/timer/${b}`, body: write({ intent_id: flags.intent, title: flags.title }) };
      }
      break;
    case "reconstruct": {
      if (b === "pending") return { method: "GET", path: "/reconstruct/pending" };
      let slices;
      try {
        slices = JSON.parse(readBody(flags));
      } catch (err) {
        if (err instanceof Usage) throw err;
        throw new Usage(`the slices are not JSON: ${err.message}`);
      }
      if (!Array.isArray(slices)) slices = slices?.slices;
      if (!Array.isArray(slices)) throw new Usage("the body must be a JSON array of slices");
      return { method: "POST", path: "/reconstruct", body: write({ date: need(b, "<date>"), base: need(flags.base, "--base <revision>"), slices }) };
    }
    case "time":
      if (b === "exclude") return { method: "POST", path: "/exclusions", body: write({ t_start: need(c, "<from>"), t_end: need(d, "<to>"), note: flags.note }) };
      if (b === "release") return { method: "DELETE", path: `/exclusions/${need(c, "<exclusion_id>")}`, body: write({}) };
      break;
    case "recategorize":
      return { method: "POST", path: `/blocks/${need(b, "<block_id>")}/recategorize`, body: write({ intent_id: need(c, "<intent_id>") }) };
  }
  throw new Usage(`unknown command: ${positionals.join(" ") || "(none)"}`);
}

function printMarkdown(data) {
  if (typeof data.markdown === "string") return process.stdout.write(data.markdown);
  if (typeof data.body === "string" && typeof data.slug === "string") {
    return process.stdout.write(`<!-- ${data.slug} · version ${data.version} of ${data.head_version} · ${data.via} -->\n${data.body}${data.body.endsWith("\n") ? "" : "\n"}`);
  }
  process.stdout.write(JSON.stringify(data, null, 2) + "\n");
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  if (flags.help || positionals[0] === "help" || positionals.length === 0) {
    process.stdout.write(HELP);
    return positionals.length === 0 && !flags.help ? 2 : 0;
  }
  const call = plan(positionals, flags);
  // A card's `thread` is its original thread, which it may lack, so card add names its writer apart.
  if (call.method !== "GET" && !(call.writer ?? call.body?.thread)) {
    throw new Usage("writes need --thread <your T3 thread id> (or LOR_THREAD / T3CODE_THREAD_ID)");
  }
  const config = loadConfig();
  const base = config.url || `http://127.0.0.1:${config.port}`;
  const refused = refusal(config, base);
  if (refused) {
    process.stderr.write(`lor: refused: ${refused}\n`);
    return 6;
  }
  let response;
  try {
    response = await fetch(`${base}/api/v1${call.path}`, {
      method: call.method,
      headers: { authorization: `Bearer ${config.token}`, ...(call.body ? { "content-type": "application/json" } : {}) },
      body: call.body ? JSON.stringify(call.body) : undefined,
    });
  } catch (err) {
    process.stderr.write(`lor: cannot reach ${base}: ${err.cause?.code ?? err.message}\n`);
    return 8;
  }
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    process.stderr.write(`lor: unexpected response (${response.status}): ${text.slice(0, 200)}\n`);
    return 1;
  }
  if (!response.ok) {
    const e = data.error ?? {};
    process.stderr.write(`lor: ${e.code ?? response.status}: ${e.message ?? "request failed"}\n`);
    if (e.detail && Object.keys(e.detail).length > 0) process.stderr.write(JSON.stringify(e.detail, null, 2) + "\n");
    return { 400: 2, 401: 4, 404: 5, 409: 6 }[response.status] ?? 1;
  }
  // A page write echoes what changed, not the whole body the caller just sent.
  if (call.method !== "GET" && call.path.startsWith("/pages")) {
    const page = data.page ?? data;
    data = {
      slug: page.slug,
      version: page.version,
      head_version: page.head_version,
      ...(data.page ? { changed: data.changed, dry_run: data.dry_run, diff: data.diff } : {}),
      warnings: data.warnings ?? [],
    };
  }
  // Other writes echo the row they made; the empty fields are noise.
  else if (call.method !== "GET" && data && typeof data === "object" && !Array.isArray(data)) {
    data = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null));
  }
  if (flags.md && typeof call.md === "function") process.stdout.write(call.md(data));
  else if (flags.md && call.md) printMarkdown(data);
  else {
    // The digest's markdown is the same content again; leave it out of JSON.
    if (call.md && typeof data.markdown === "string") delete data.markdown;
    process.stdout.write(JSON.stringify(data, null, 2) + "\n");
  }
  const list = data.results ?? data.cards;
  return Array.isArray(list) && list.length === 0 ? 3 : 0;
}

/**
 * Exit once stdout and stderr have taken everything written to them. A pipe takes 64 KB at once
 * and Node queues the rest, which `process.exit` alone throws away: `lor page read <long page>
 * --md | tail` lost the page's end (lor-hnua). A write's callback runs after the writes before it.
 */
function exit(code) {
  process.stdout.write("", () => process.stderr.write("", () => process.exit(code)));
}
// A reader that stops early (`| head`) closes the pipe. That is its choice and not a failure:
// the queued writes are dropped, their callbacks still run, and lor ends with its own exit code.
for (const stream of [process.stdout, process.stderr]) stream.on("error", () => {});

main().then(exit, (err) => {
  if (err instanceof Usage) {
    process.stderr.write(`lor: ${err.message}\nRun \`lor help\` for the verbs.\n`);
    return exit(2);
  }
  process.stderr.write(`lor: ${err.stack ?? err}\n`);
  exit(1);
});
