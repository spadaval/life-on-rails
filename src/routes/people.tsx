// People: who matters and when you were last in touch, and one hub per person
// with their page, what was said lately, and what waits on them.
import { useState } from "react";
import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { Ago } from "../components/Ago.js";
import { dueLabel } from "../components/format.js";
import { byRef } from "../components/links.js";
import { Markdown } from "../components/Markdown.js";
import { Empty, Notice, PageHead, Panel } from "../components/ui.js";
import { getPeopleFn, getPersonFn, setPersonFn } from "../server/functions/memory.js";
import { GlobalActions } from "./__root.js";

const Search = z.object({
  /** A person's hub: their id, or their name by link. */
  id: z.coerce.string().optional(),
  filter: z.enum(["important", "all", "keep-in-touch", "overdue", "birthdays", "groups"]).optional(),
  q: z.string().optional(),
});

export const Route = createFileRoute("/people")({
  validateSearch: (search) => Search.parse(search),
  loaderDeps: ({ search }) => ({ id: search.id, filter: search.filter, q: search.q }),
  loader: async ({ deps }) => {
    const id = deps.id ? await personId(deps.id) : null;
    return id ? { person: await getPersonFn({ data: { id } }), list: null } : { person: null, list: await getPeopleFn({ data: { filter: deps.filter, q: deps.q } }) };
  },
  component: People,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `id=` is an id, or a name a link gives (ids change each time the demo set loads): the person of that name, else the first found. */
async function personId(ref: string): Promise<string | null> {
  if (UUID.test(ref)) return ref;
  const { people } = await getPeopleFn({ data: { filter: "all", q: ref } });
  return (byRef(people, ref, (p) => p.name) ?? people[0])?.id ?? null;
}

type Act = (fn: () => Promise<unknown>, done?: string) => Promise<void>;
type List = NonNullable<Awaited<ReturnType<typeof getPeopleFn>>>;
type Hub = Awaited<ReturnType<typeof getPersonFn>>;

const CADENCES: [string, number | null][] = [
  ["No cadence", null],
  ["Every week", 7],
  ["Every 2 weeks", 14],
  ["Every month", 30],
  ["Every 2 months", 60],
  ["Every 3 months", 90],
  ["Every 6 months", 182],
  ["Every year", 365],
];

const FILTERS = [
  { id: "important", label: "Who matters" },
  { id: "keep-in-touch", label: "Keeping in touch" },
  { id: "overdue", label: "Due a hello" },
  { id: "birthdays", label: "Birthdays soon" },
  { id: "all", label: "Everyone" },
  { id: "groups", label: "Groups" },
] as const;

const VIA: Record<string, string> = { mail_in: "they emailed", mail_out: "you emailed", meeting: "you met", phone: "call, text or WhatsApp" };
const bday = (b: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`2000-${b.slice(-5)}T12:00:00Z`));

function People() {
  const { person, list } = Route.useLoaderData();
  const count = list && (list.total > list.people.length ? `${list.people.length} of ${list.total} shown` : `${list.total} shown`);
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const act: Act = async (fn, done) => {
    try {
      await fn();
      setNotice(done ?? null);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
    await router.invalidate();
  };

  return (
    <div className="space-y-5 pb-4">
      <PageHead title="People" sub={person?.entity.name ?? count}>
        <GlobalActions />
      </PageHead>
      <Notice text={notice} onClose={() => setNotice(null)} />
      {person ? <PersonHub hub={person} act={act} /> : list ? <PeopleList list={list} act={act} /> : null}
    </div>
  );
}

function Cadence({ id, name, days, act }: { id: string; name: string; days: number | null; act: Act }) {
  return (
    <select
      className="input w-[150px] max-w-full py-1 @max-[860px]:min-h-11"
      aria-label={`Keep in touch with ${name}`}
      value={days ?? ""}
      onChange={(e) => act(() => setPersonFn({ data: { id, keepInTouchDays: e.target.value ? Number(e.target.value) : null } }))}
    >
      {CADENCES.map(([label, d]) => (
        <option key={label} value={d ?? ""}>
          {label}
        </option>
      ))}
      {days !== null && !CADENCES.some(([, d]) => d === days) ? <option value={days}>Every {days} days</option> : null}
    </select>
  );
}

function PeopleList({ list, act }: { list: List; act: Act }) {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/people" });
  const [q, setQ] = useState(search.q ?? "");
  const filter = search.filter ?? "important";
  const { people, total } = list;

  return (
    <Panel bodyClass="@container">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <nav aria-label="People filters" className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-sm border border-edge bg-edge @[360px]:grid-cols-3 @[660px]:w-auto @[660px]:grid-cols-6">
          {FILTERS.map((f) => (
            <Link
              key={f.id}
              to="/people"
              search={{ filter: f.id === "important" ? undefined : f.id, q: search.q }}
              activeOptions={{ exact: true, explicitUndefined: true }}
              aria-current={filter === f.id ? "page" : undefined}
              className={`flex min-h-11 items-center justify-center px-2 text-center text-small hover:text-txt focus-visible:-outline-offset-2 @[660px]:min-h-9 ${filter === f.id ? "row-sel text-txt" : "bg-panel text-mute"}`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        <form
          className="flex w-full gap-2 @[660px]:max-w-[380px] @[1060px]:ml-auto"
          onSubmit={(e) => {
            e.preventDefault();
            void navigate({ search: (s) => ({ ...s, q: q.trim() || undefined }) });
          }}
        >
          <input className="input min-h-11 min-w-0 @[660px]:min-h-0" placeholder="Name, email, or number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a person" />
          <button className="btn btn-secondary" type="submit">
            Find
          </button>
        </form>
      </div>

      {total === 0 ? (
        <Empty>{filter === "important" && !search.q ? "No one yet. People arrive from Google Contacts once LoR is signed in, and the agent adds people who matter." : "No one matches."}</Empty>
      ) : (
        <table className="block w-full table-fixed text-left text-body @[860px]:table" aria-label={filter === "groups" ? "Groups" : "People"}>
          <thead className="@max-[860px]:sr-only">
            <tr className="cond border-b border-line text-small text-dim">
              <th scope="col" className="w-[30%] py-2 pr-4 font-medium">Name</th>
              <th scope="col" className="w-[19%] py-2 pr-4 font-medium">Last in touch</th>
              <th scope="col" className="py-2 pr-4 font-medium">Birthday</th>
              <th scope="col" className="w-[176px] py-2 pr-4 font-medium">Keep in touch</th>
              <th scope="col" className="w-[18%] py-2 font-medium">Mail goes straight to the agent</th>
            </tr>
          </thead>
          <tbody className="@max-[860px]:block">
            {people.map((p) => (
              <tr key={p.id} className="border-b border-line align-top @[860px]:hover:bg-raised @max-[860px]:grid @max-[860px]:grid-cols-[3fr_2fr] @max-[860px]:gap-x-3 @max-[860px]:py-2">
                <th scope="row" className="col-span-full py-2.5 font-normal @[860px]:pr-4 [overflow-wrap:anywhere]">
                  <Link to="/people" search={{ id: p.id }} className="link font-medium @max-[860px]:text-lead">
                    {p.name}
                  </Link>
                  {p.kind !== "person" ? <span className="chip ml-2">{p.kind}</span> : null}
                  {p.page ? <span className="ml-2 text-small text-dim">has a page</span> : null}
                  {p.identifiers.length > 0 ? <span className="block text-small text-dim">{p.identifiers.map((i) => i.value).join(" · ")}</span> : null}
                </th>
                <td className="pb-2.5 @[860px]:pt-2.5 @[860px]:pr-4">
                  <span aria-hidden="true" className="cond block text-small font-medium text-dim @[860px]:hidden">Last in touch</span>
                  <LastTouch p={p} />
                </td>
                <td className="pb-2.5 @[860px]:pt-2.5 @[860px]:pr-4 text-mute">
                  <span aria-hidden="true" className="cond block text-small font-medium text-dim @[860px]:hidden">Birthday</span>
                  <Birthday p={p} />
                </td>
                <td className="col-span-full @max-[860px]:flex @max-[860px]:items-center @max-[860px]:justify-between @max-[860px]:gap-2 @[860px]:py-2 @[860px]:pr-4">
                  <span aria-hidden="true" className="cond block text-small font-medium text-dim @[860px]:hidden">Keep in touch</span>
                  <Cadence id={p.id} name={p.name} days={p.keep_in_touch_days} act={act} />
                </td>
                <td className="col-span-full">
                  <div className="flex items-center justify-between gap-2">
                    <span aria-hidden="true" className="text-small text-mute @[860px]:hidden">Mail goes straight to the agent</span>
                    <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
                      <input
                        type="checkbox"
                        checked={p.priority}
                        onChange={(e) => act(() => setPersonFn({ data: { id: p.id, priority: e.target.checked } }))}
                        aria-label={`${p.name}'s mail reaches the agent at once`}
                      />
                    </label>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

type Person = List["people"][number];

function LastTouch({ p }: { p: Person }) {
  return (
    <>
      {p.last.at ? (
        <>
          <Ago iso={p.last.at} />
          {p.last.via ? <span className="block text-small text-dim">{VIA[p.last.via]}</span> : null}
        </>
      ) : (
        <span className="text-dim">Not seen yet</span>
      )}
      {p.overdue_by !== null && p.overdue_by > 0 ? <span className="block text-small text-or">{p.overdue_by} days past the cadence</span> : null}
    </>
  );
}

function Birthday({ p }: { p: Person }) {
  if (!p.birthday) return <span className="text-dim">—</span>;
  return (
    <>
      {bday(p.birthday)}
      {p.birthday_in !== null && p.birthday_in <= 30 ? (
        <span className="block text-small text-or">
          {p.birthday_in === 0 ? "today" : `in ${p.birthday_in} days`}
          {p.turning ? `, turning ${p.turning}` : ""}
        </span>
      ) : null}
    </>
  );
}

function PersonHub({ hub, act }: { hub: Hub; act: Act }) {
  const { entity: e, person: p, page, waiting, today } = hub;
  const clock = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: hub.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const channels = e.last_contact
    ? (["mail_in", "mail_out", "meeting", "phone"] as const).filter((c) => e.last_contact![c]).map((c) => [VIA[c]!, e.last_contact![c]!] as const)
    : [];

  return (
    <div className="space-y-[22px]">
      <p className="text-body">
        <Link to="/people" className="text-mute hover:text-txt">
          ← Everyone
        </Link>
      </p>
      <div className="grid items-start gap-[22px] xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-[22px]">
          <Panel title={e.name} aside={e.kind !== "person" ? e.kind : undefined}>
            {e.aliases.length > 0 ? <p className="text-small text-dim">also {e.aliases.join(", ")}</p> : null}
            <ul className="mt-1 text-small text-mute">
              {e.identifiers.map((i) => (
                <li key={`${i.kind}:${i.value}`} className="truncate">
                  {i.value}
                </li>
              ))}
            </ul>
            <dl className="mt-4 grid grid-cols-[120px_1fr] items-baseline gap-x-3 gap-y-2 text-body">
              <dt className="cond text-small font-medium text-dim">Last in touch</dt>
              <dd>{p ? <LastTouch p={p} /> : <span className="text-dim">Not seen yet</span>}</dd>
              {channels.length > 1
                ? channels.map(([label, at]) => (
                    <div key={label} className="contents text-small text-mute">
                      <dt className="pl-2">{label}</dt>
                      <dd>
                        <Ago iso={at} />
                      </dd>
                    </div>
                  ))
                : null}
              <dt className="cond text-small font-medium text-dim">Birthday</dt>
              <dd>{p ? <Birthday p={p} /> : "—"}</dd>
              <dt className="cond text-small font-medium text-dim">Keep in touch</dt>
              <dd>
                <Cadence id={e.id} name={e.name} days={e.keep_in_touch_days} act={act} />
              </dd>
              <dt className="cond text-small font-medium text-dim">Their mail</dt>
              <dd>
                <label className="flex items-center gap-2 text-mute">
                  <input type="checkbox" checked={e.priority} onChange={(ev) => act(() => setPersonFn({ data: { id: e.id, priority: ev.target.checked } }))} />
                  goes straight to the agent
                </label>
              </dd>
            </dl>
          </Panel>

          <Panel title="Waiting on them" aside={waiting.length || undefined}>
            {waiting.length === 0 ? <Empty>Nothing is waiting on {e.name.split(" ")[0]}.</Empty> : null}
            <ul>
              {waiting.map((w) => (
                <li key={w.id} className="flex items-baseline justify-between gap-2 border-t border-line py-1.5 first:border-t-0">
                  <Link to="/goals" search={{ id: w.id }} className="hover:text-or">
                    {w.title}
                  </Link>
                  {w.due ? <span className={`shrink-0 text-small ${w.due === today ? "text-or" : "text-dim"}`}>{dueLabel(w.due, today)}</span> : null}
                </li>
              ))}
            </ul>
          </Panel>

          {e.members.length > 0 || e.groups.length > 0 ? (
            <Panel title={e.kind === "group" ? "Members" : "Groups"} aside={e.members.length || e.groups.length}>
              <ul className="text-body">
                {e.kind === "group"
                  ? e.members.map((m) => (
                      <li key={m.identifier} className="py-0.5">
                        {m.entity_id ? (
                          <Link to="/people" search={{ id: m.entity_id }} className="link">
                            {m.name}
                          </Link>
                        ) : (
                          <span className="text-mute">{m.identifier}</span>
                        )}
                      </li>
                    ))
                  : e.groups.map((g) => (
                      <li key={g.id} className="py-0.5">
                        <Link to="/people" search={{ id: g.id }} className="link">
                          {g.name}
                        </Link>
                      </li>
                    ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <div className="min-w-0 space-y-[22px]">
          <Panel
            title={page ? "Their page" : hub.notesUnavailable ? "Notes unavailable" : "No page yet"}
            aside={
              page ? (
                <Link to="/notes" search={{ slug: page.slug }} className="btn btn-secondary btn-sm">
                  Open in Notes
                </Link>
              ) : undefined
            }
            bodyClass="px-7 py-5"
          >
            {page ? (
              <>
                <Markdown source={page.body} unavailable={slug => !page.links.includes(slug)} />
                <p className="mt-4 text-small text-dim">
                  last written by {page.via} · <Ago iso={page.written_at} />
                </p>
              </>
            ) : hub.notesUnavailable ? (
              <Empty>Check again when note storage is available.</Empty>
            ) : (
              <Empty>The agent writes a page for someone once there is something worth keeping about them.</Empty>
            )}
          </Panel>

          {e.recent_messages.length > 0 ? (
            <Panel title="Messages" aside="latest">
              <ul>
                {e.recent_messages.map((m, i) => (
                  <li key={i} className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 border-t border-line py-1.5 text-body first:border-t-0">
                    <span className="text-small text-mute">{clock(m.at)}</span>
                    <span className="min-w-0">
                      <span className={`text-small ${m.direction === "out" ? "text-mute" : "text-cy"}`}>
                        {m.direction === "out" ? "you" : (m.from ?? e.name)}
                        {m.group ? ` in ${m.group}` : ""}
                        {m.kind === "whatsapp" ? " · WhatsApp" : " · text"}
                      </span>
                      <span className="block break-words">{m.text ?? <span className="text-dim">(no text)</span>}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {e.recent_mail.length > 0 ? (
            <Panel title="Mail" aside="latest, headers only">
              <ul>
                {e.recent_mail.map((m) => (
                  <li key={m.gmail_id} className="grid grid-cols-[110px_60px_minmax(0,1fr)] gap-x-3 border-t border-line py-1.5 text-body first:border-t-0">
                    <span className="text-small text-mute">{clock(m.at)}</span>
                    <span className="text-small text-dim">{m.direction === "sent" ? "you sent" : "they sent"}</span>
                    <a href={`https://mail.google.com/mail/u/0/#all/${m.gmail_id}`} target="_blank" rel="noreferrer" className="truncate hover:text-or">
                      {m.subject ?? "(no subject)"}
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
