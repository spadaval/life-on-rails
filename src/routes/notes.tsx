// Notes: the wiki the agent and the owner both write. An index by folder, the
// reader with what links here, and the whole wiki as a star map.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Link, createFileRoute, useBlocker, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { Ago } from "../components/Ago.js";
import { Markdown } from "../components/Markdown.js";
import { StarMap } from "../components/StarMap.js";
import { Empty, Notice, PageHead, Panel, Star } from "../components/ui.js";
import { createPageFn, getNotesFn, pageHeadFn, revertPageFn, savePageFn, searchNotesFn, setInDigestFn, takeBackFn } from "../server/functions/memory.js";
import { type Merge, carry, join, mergeDraft } from "../shared/merge.js";
import { NoteEditor } from "../components/NoteEditor.js";
import { possibleTopicMember } from "../shared/topicScope.js";
import { folderOf, titleFromSlug, wikiExcerpt } from "../shared/wiki.js";
import { GlobalActions } from "./__root.js";

declare module "@tanstack/react-router" {
  interface HistoryState {
    noteDraft?: string;
  }
}

const Search = z.object({
  slug: z.string().optional(),
  version: z.coerce.number().int().optional(),
  view: z.enum(["graph"]).optional(),
  /** Opens the page's history at its head, by link (an older version opens it anyway). */
  history: z.coerce.boolean().optional(),
});

export const Route = createFileRoute("/notes")({
  validateSearch: (search) => Search.parse(search),
  loaderDeps: ({ search }) => ({ slug: search.slug, version: search.version, graph: search.view === "graph" }),
  loader: ({ deps }) => getNotesFn({ data: deps }),
  component: Notes,
});

type Data = Awaited<ReturnType<typeof getNotesFn>>;
type Page = Data["pages"][number];
type Act = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;
const unavailablePage = (data: Data, slug: string) => (data.unavailableGroups.topicCandidates && possibleTopicMember(slug) && !data.unavailableGroups.topicExceptions?.includes(slug)) || (data.unavailableGroups.topicNamespace && slug.startsWith("topics/") && !data.unavailableGroups.topicExceptions?.includes(slug)) || data.unavailableGroups.topics.includes(slug) || (data.unavailableGroups.dated && /^(days|weeks)\//.test(slug));

/** Folders whose pages are dated: newest first, and folded away unless open. */
const DATED = new Set(["days", "weeks", "briefs"]);

function writer(via?: string) {
  return via === "ui" ? "you" : via === "agent" ? "the agent" : via === "seed" ? "LoR setup" : via === "file" ? "the file editor" : "unknown";
}

const RefreshRefusal = createContext<(slug: string) => void>(() => {});

function Notes() {
  const loaded = Route.useLoaderData();
  const search = Route.useSearch();
  const [outage, setOutage] = useState<{ origin: Data; data: Data } | null>(null);
  const data = outage?.origin === loaded ? outage.data : loaded;
  const refreshRefusal = (slug: string) => {
    // A storage refusal can arrive without a focus event. Hide the stale
    // group immediately. Query in place so a failed loader cannot unmount
    // the editor. Only a result for this loader and refusal can replace it.
    const dated = /^(days|weeks)\//.test(slug);
    const hidden = (name: string) => dated ? /^(days|weeks)\//.test(name) : possibleTopicMember(name);
    const pending = {
      origin: loaded,
      data: {
        ...data, page: null, layout: null,
        pages: data.pages.filter(p => !hidden(p.slug)).map(p => ({ ...p, links: p.links.filter(link => !hidden(link)) })),
        unavailableGroups: { ...data.unavailableGroups, ...(dated ? { dated: true } : { topicCandidates: true, topicExceptions: [] }) },
      },
    };
    setOutage(pending);
    void getNotesFn({ data: { slug, graph: false } }).then(
      next => setOutage(old => old === pending ? { origin: loaded, data: next } : old),
      () => { /* Keep the draft and conservative omissions until the next successful read. */ },
    );
  };
  const router = useRouter();
  const navigate = useNavigate({ from: "/notes" });
  // Refresh the mixed index and connections as well as LiveBody's head.
  // Otherwise an unavailable head leaves cached dated metadata on screen.
  useEffect(() => {
    const refresh = () => { void router.invalidate(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const noteDraft = useLocation({ select: (location) => location.state.noteDraft });
  // Consume Search's handoff once. Back or reload after Cancel or Save must not reopen it.
  useEffect(() => {
    if (noteDraft === undefined) return;
    void navigate({ replace: true, state: {} });
    setDraft(noteDraft);
  }, [navigate, noteDraft]);

  const act: Act = async (fn, done) => {
    let ok = true;
    try {
      await fn();
      setNotice(done ?? null);
    } catch (err) {
      ok = false;
      setNotice(err instanceof Error ? err.message : String(err));
    }
    // Reload only after a success: a refused save must keep what was typed.
    if (ok) await router.invalidate();
    return ok;
  };
  const graph = search.view === "graph";

  // Following a link to a page nobody has written yet starts it.
  const follow = async (slug: string, label: string | null) => {
    if (unavailablePage(data, slug)) { void navigate({ search: { slug } }); return; }
    if (!data.pages.some((p) => p.slug === slug)) {
      const title = label ?? titleFromSlug(slug);
      if (!(await act(() => createPageFn({ data: { slug, title, body: `# ${title}\n\n` } }), `Started “${title}”.`))) return;
    }
    void navigate({ search: { slug } });
  };

  return (
    <div className="space-y-5 pb-4">
      {data.unavailableGroups.dated ? <p role="status">Dated pages unavailable. Keep any open draft here until the journal reconnects. Other available pages can still be edited.</p> : null}
      {data.unavailableGroups.topicCandidates || data.unavailableGroups.topicNamespace || data.unavailableGroups.topics.length ? <p role="status">Topic pages unavailable. Keep any open draft here until the topic repository reconnects. Other available pages can still be edited.</p> : null}
      <PageHead title="Notebook" sub={`${data.pages.length} ${data.unavailable ? "available " : ""}pages in LoR`}>
        <GlobalActions />
      </PageHead>

      <div className="flex flex-wrap items-center gap-3">
        <nav className="seg" aria-label="Show">
          <Link to="/notes" search={{ slug: search.slug }} className={`px-4 ${!graph ? "active" : ""}`}>
            Pages
          </Link>
          <Link to="/notes" search={{ slug: search.slug, view: "graph" }} className={`px-4 ${graph ? "active" : ""}`}>
            Graph
          </Link>
        </nav>
        {draft === null ? <button className="btn btn-secondary" onClick={() => setDraft("")}>New note</button> : null}
        {data.filesEnabled ? <Link to="/notebook-files" preload={false} className="btn btn-quiet">Markdown files</Link> : null}
      </div>

      {draft !== null ? (
        <NewPage
          initialBody={draft}
          unavailable={slug => unavailablePage(data, slug)}
          pages={data.pages}
          onCancel={() => setDraft(null)}
          onCreate={(input) =>
            act(() => createPageFn({ data: input })).then((ok) => {
              if (!ok) return false;
              setDraft(null);
              return true;
            })
          }
        />
      ) : null}

      <Notice text={notice} onClose={() => setNotice(null)} />

      {graph ? <GraphView data={data} selected={search.slug ?? null} /> : (
        <RefreshRefusal.Provider value={refreshRefusal}>
          <PagesView data={data} act={act} onFollow={follow} />
        </RefreshRefusal.Provider>
      )}
    </div>
  );
}

function GraphView({ data, selected }: { data: Data; selected: string | null }) {
  const navigate = useNavigate({ from: "/notes" });
  const page = data.pages.find((p) => p.slug === selected) ?? null;
  const linksIn = page ? data.pages.filter((p) => p.links.includes(page.slug)) : [];
  const linksOut = page ? page.links.map((l) => data.pages.find((p) => p.slug === l)!).filter(Boolean) : [];
  return (
    <div className="grid items-start gap-[22px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="panel h-[62vh] xl:h-[calc(100dvh-196px)] xl:min-h-[560px]">
        <div className="face">
          <StarMap
            pages={data.pages}
            layout={data.layout ?? {}}
            selected={selected}
            onSelect={(slug) => void navigate({ search: { view: "graph", slug: slug ?? undefined }, replace: true })}
            onOpen={(slug) => void navigate({ search: { slug } })}
          />
        </div>
      </div>
      <aside className="xl:sticky xl:top-4">
        {page ? (
          <Panel framed title={page.title} aside={<Link to="/notes" search={{ slug: page.slug }} className="btn btn-primary btn-sm">Read</Link>}>
            <p className="text-small text-dim">
              {page.slug} · last changed by {writer(page.last_via)} <Ago iso={page.updated_at} />
            </p>
            <LinkList title="Links here" pages={linksIn} graph />
            <LinkList title="Links to" pages={linksOut} graph />
          </Panel>
        ) : (
          <Panel title="Nothing selected">
            <Empty>Pick a page to light up what it links to and what links to it. Pick it again to read it. Drag to pan, scroll to zoom.</Empty>
          </Panel>
        )}
      </aside>
    </div>
  );
}

function LinkList({ title, pages, graph = false }: { title: string; pages: { slug: string; title: string }[]; graph?: boolean }) {
  return (
    <section className="mt-4">
      <h4 className="cond flex justify-between border-b border-line pb-1 text-small font-semibold text-mute">
        {title}
        <span className="font-sans text-small font-normal text-dim">{pages.length}</span>
      </h4>
      {pages.length === 0 ? <p className="py-1.5 text-small text-dim">None.</p> : null}
      <ul className="mt-1">
        {pages.map((p) => (
          <li key={p.slug} className="py-1">
            <Link to="/notes" search={graph ? { view: "graph", slug: p.slug } : { slug: p.slug }} className="hover:text-or">
              {p.title}
            </Link>
            {folderOf(p.slug) ? <span className="ml-2 text-small text-dim">{folderOf(p.slug)}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PagesView({ data: loaded, act, onFollow }: { data: Data; act: Act; onFollow: (slug: string, label: string | null) => void }) {
  const { history, slug, version } = Route.useSearch();
  // Keep only this mounted editor alive during an outage. Graph and history
  // navigation must never reopen an unavailable head from a previous view.
  // A History link to the current version mounts the live editor too.
  // Retain only the very same request, never another version or route.
  const editor = useRef<{ requested?: number; page: NonNullable<Data["page"]> } | null>(null);
  if (!slug || !unavailablePage(loaded, slug)) {
    const page = loaded.page;
    editor.current = page && page.view.version === page.view.head_version ? { requested: version, page } : null;
  } else if (editor.current?.page.view.slug !== slug || editor.current.requested !== version) editor.current = null;
  const prior = editor.current?.page;
  const data = slug && unavailablePage(loaded, slug) && prior
    ? { ...loaded, page: { ...prior, destination: null, fileCommand: null, history: [], backlinks: [], missing: [], authors: [], diff: null } }
    : loaded;
  const current = data.page?.view.slug ?? null;
  const [filter, setFilter] = useState("");
  const [mine, setMine] = useState(false);
  const [browse, setBrowse] = useState(false);
  const f = filter.trim().toLowerCase();
  const [result, setResult] = useState<{ query: string; hits: Awaited<ReturnType<typeof searchNotesFn>> | null }>();
  useEffect(() => {
    if (!f) return;
    let current = true;
    const id = window.setTimeout(() => {
      void searchNotesFn({ data: { q: f } }).then(
        (hits) => { if (current) setResult({ query: f, hits }); },
        () => { if (current) setResult({ query: f, hits: null }); },
      );
    }, 200);
    return () => { current = false; window.clearTimeout(id); };
  }, [f, data.pages]);
  const returnedHits = result?.query === f ? result.hits : undefined;
  const hits = returnedHits === null ? null : returnedHits?.filter(hit => data.pages.some(p => p.slug === hit.slug));
  const titles = new Map(data.pages.map((p) => [p.slug, p.title]));
  const snippets = new Map(hits?.map((hit) => [hit.slug, wikiExcerpt(hit.snippet, titles)]));
  const match = (p: Page) => !f || p.title.toLowerCase().includes(f) || p.slug.includes(f);
  const matching = data.pages.filter((p) => match(p) || snippets.has(p.slug));
  const pinned = matching.filter((p) => p.in_digest);
  const folders = new Map<string, Page[]>();
  for (const p of matching.filter((p) => !p.in_digest)) {
    const k = folderOf(p.slug);
    if (!folders.has(k)) folders.set(k, []);
    folders.get(k)!.push(p);
  }
  const order = [...folders.keys()].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : Number(DATED.has(a)) - Number(DATED.has(b)) || a.localeCompare(b)));
  const recent = data.pages.filter((p) => !mine || p.created_via === "ui").sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 12);

  const item = (p: Page) => (
    <li key={p.slug}>
      <Link to="/notes" search={{ slug: p.slug }} className={`block px-2 py-2 ${current === p.slug ? "row-sel" : "hover:bg-raised"}`}>
        <span className="block wrap-anywhere">{p.title}</span>
        {f ? <span className="block text-small wrap-anywhere text-mute">{p.slug} · by {writer(p.created_via)}</span> : null}
        {snippets.get(p.slug) ? <span className="mt-1 block text-small wrap-anywhere text-mute">{snippets.get(p.slug)}</span> : null}
      </Link>
    </li>
  );

  return (
    <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(280px,26%)_minmax(0,1fr)]">
      <Panel className={`lg:sticky lg:top-4 ${data.page ? "hidden lg:block" : ""}`} bodyClass="lg:max-h-[calc(100dvh-48px)] lg:overflow-y-auto">
        <input type="search" className="input mb-3" placeholder="Find a title, path or phrase" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search notebook" />
        {f ? <p role="status" className="mb-3 text-small text-mute">
          {hits === undefined ? "Searching text…" : hits === null ? "Text search unavailable. Showing title and path matches." : hits.length === 30 ? "Top 30 text results plus title and path matches" : matching.length ? `${matching.length} matching ${matching.length === 1 ? "page" : "pages"}` : "No matches. Try another phrase."}
        </p> : null}
        {!f ? <button className="btn btn-secondary lg:hidden" aria-expanded={browse} onClick={() => setBrowse(!browse)}>{browse ? "Hide folders" : "Browse folders"}</button> : null}
        <div className={f || browse ? "mt-2" : "hidden lg:block"}>
        {pinned.length > 0 ? (
          <section className="mb-3">
            <h3 className="cond mb-1 flex items-center gap-1.5 text-small font-medium text-dim">
              <Star size={8} className="text-or" /> Loaded into every agent run
            </h3>
            <ul className="-mx-2">{pinned.map((p) => item(p))}</ul>
          </section>
        ) : null}
        {order.map((k) => {
          const list = folders.get(k)!;
          const dated = DATED.has(k);
          const sorted = dated ? [...list].sort((a, b) => b.slug.localeCompare(a.slug)) : list;
          const open = !!f || !dated || (current !== null && folderOf(current) === k);
          return (
            <details key={k} open={open} className="mb-2 group">
              <summary className="cond flex cursor-pointer list-none items-center justify-between py-1 text-small font-medium text-dim hover:text-txt">
                <span>
                  <span className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>
                  {k || "Other"}
                </span>
                <span className="font-sans font-normal">{list.length}</span>
              </summary>
              <ul className="-mx-2">{sorted.map((p) => item(p))}</ul>
            </details>
          );
        })}
        </div>
      </Panel>

      {data.page ? (
        <PageView
          key={`${data.page.view.slug}@${data.page.view.version === data.page.view.head_version ? "head" : data.page.view.version}`}
          page={data.page}
          pages={data.pages}
          unavailable={(slug) => unavailablePage(data, slug)}
          history={!!history}
          act={act}
          onFollow={onFollow}
        />
      ) : (
        <div className={`min-w-0 space-y-4 ${f ? "hidden lg:block" : ""}`}>
          {slug && !unavailablePage(data, slug) ? <p role="status" className="wrap-anywhere">Could not find {version ? `version ${version} of ` : ""}{slug}. <Link className="link" to="/notes">All notes</Link></p> : null}
          <Panel title="Recently changed" aside={
            <label className="flex cursor-pointer items-center gap-2 py-1">
              <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Started by me
            </label>
          }>
          {!recent.length ? <Empty>{mine ? "No pages started by you yet." : data.unavailable ? "No ordinary pages available." : "Your first note will appear here."}</Empty> : null}
          <ul>
            {recent.map((p) => (
              <li key={p.slug} className="border-t border-line first:border-t-0">
                <Link to="/notes" search={{ slug: p.slug }} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3 hover:bg-raised">
                  <span className="min-w-0 wrap-anywhere">
                    <span className="font-medium">{p.title}</span>
                    <span className="block text-small text-mute">{p.slug} · started by {writer(p.created_via)}</span>
                  </span>
                  <span className="text-small text-mute">Edited by {writer(p.last_via)} · <Ago iso={p.updated_at} /></span>
                </Link>
              </li>
            ))}
          </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}

function NewPage({ pages, initialBody, unavailable, onCreate, onCancel }: {
  initialBody: string;
  unavailable: (slug: string) => boolean;
  pages: Page[];
  onCreate: (input: { slug: string; title: string; body: string }) => Promise<boolean>;
  onCancel: () => void;
}) {
  const navigate = useNavigate({ from: "/notes" });
  const [path, setPath] = useState<string>();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState(initialBody);
  const [saving, setSaving] = useState(false);
  const saved = useRef(false);
  const heading = title.trim() || body.trim().split("\n")[0]!.slice(0, 80);
  const stem = "notes/" + (heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "note");
  const used = new Set(pages.map((p) => p.slug));
  let suggestion = stem;
  for (let i = 2; used.has(suggestion); i++) suggestion = `${stem}-${i}`;
  const slug = path?.trim() ?? suggestion;
  const duplicate = used.has(slug);
  const withheld = unavailable(slug);
  const dirty = () => !saved.current && !!(title || body || path);
  const discard = () => !saving && (!dirty() || window.confirm("Discard this unsaved note?"));
  useBlocker({
    shouldBlockFn: () => {
      if (saved.current) return false;
      if (!discard()) return true;
      onCancel();
      return false;
    },
    enableBeforeUnload: dirty,
  });

  return (
    <form className="space-y-3 bg-panel p-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!heading || !slug || duplicate || withheld || saving) return;
      setSaving(true);
      const text = title.trim() ? `# ${heading}\n\n${body}` : body;
      if (await onCreate({ slug, title: heading, body: text })) {
        saved.current = true;
        void navigate({ search: { slug } });
      } else setSaving(false);
    }}>
      <input className="input" placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" disabled={saving} />
      <textarea className="input min-h-32 resize-y py-3" autoFocus value={body} onChange={(e) => setBody(e.target.value)}
        placeholder="Write a note…" aria-label="Note text" disabled={saving} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex w-full min-w-0 items-center gap-2 text-small text-mute sm:w-auto sm:flex-1">
          LoR <input className="input min-w-0" aria-label="Page path" value={path ?? suggestion} onChange={(e) => setPath(e.target.value)} disabled={saving} />
        </label>
        <button className="btn btn-secondary" type="submit" disabled={!heading || !slug || duplicate || withheld || saving}>{saving ? "Saving…" : "Save note"}</button>
        <button className="btn btn-quiet" type="button" onClick={() => { if (discard()) onCancel(); }} disabled={saving}>Cancel</button>
      </div>
      {withheld ? <p role="status">That page’s storage is unavailable. Keep your draft until it reconnects.</p> : null}
      {duplicate ? <p role="status">That path already exists. Choose a different path.</p> : null}
    </form>
  );
}

function PageView({ page, pages, unavailable, history: historyLinked, act, onFollow }: { page: NonNullable<Data["page"]>; pages: Page[]; unavailable: (slug: string) => boolean; history: boolean; act: Act; onFollow: (slug: string, label: string | null) => void }) {
  const { view, history, diff, backlinks, missing } = page;
  const navigate = useNavigate({ from: "/notes" });
  const [showHistory, setShowHistory] = useState(historyLinked || view.version !== view.head_version);
  const isHead = view.version === view.head_version;
  const title = view.title.trim() || titleFromSlug(view.slug);
  const hasHeading = view.body.trimStart().split("\n", 1)[0]?.trimEnd() === `# ${title}`;
  const linksOut = (pages.find((p) => p.slug === view.slug)?.links ?? []).map((l) => pages.find((p) => p.slug === l)!).filter(Boolean);

  return (
    <div className="grid min-w-0 items-start gap-[22px] wrap-anywhere 2xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-[22px]">
        <Panel
          framed={isHead}
          title={<span id="note-title" className={hasHeading ? "sr-only" : undefined}>{title}</span>}
          aside={
            <Link to="/notes" className="text-mute hover:text-txt lg:hidden">
              All pages
            </Link>
          }
          bodyClass="sm:px-7 sm:py-5"
        >
          <p className="mb-4 border-b border-line pb-3 text-small wrap-anywhere text-mute">
            LoR / {view.slug}{page.destination ? ` · Markdown original: ${page.destination}` : ""} · started by {writer(history.at(-1)?.via)} · version {view.version} of {view.head_version} by {writer(view.via)}
            {view.source_ref && view.via === "agent" ? ` · thread ${view.source_ref.slice(0, 8)}` : ""} · <Ago iso={view.written_at} />
            {view.entity_id ? (
              <>
                {" · "}
                <Link to="/people" search={{ id: view.entity_id }} className="link">
                  their page in People
                </Link>
              </>
            ) : null}
          </p>
          {page.fileCommand ? <p className="mb-4 text-small text-mute">A file save stays a draft. Review it locally with <code>{page.fileCommand}</code> before importing it.</p> : null}
          {!isHead ? (
            <div className="row-sel mb-4 flex flex-wrap items-center justify-between gap-2 rounded-sm px-3 py-2 text-body">
              <span>You are looking at an old version.</span>
              <span className="flex flex-wrap gap-2">
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    act(() => revertPageFn({ data: { slug: view.slug, version: view.version } }), `Reverted to version ${view.version}.`).then((ok) => { if (ok) void navigate({ search: { slug: view.slug } }); })
                  }
                >
                  Revert to this version
                </button>
                <Link to="/notes" search={{ slug: view.slug }} className="btn btn-secondary btn-sm">
                  Back to current
                </Link>
              </span>
            </div>
          ) : null}

          {isHead ? (
            <LiveBody key={view.slug} fileCommand={page.fileCommand} view={view} authors={page.authors} pages={pages} unavailable={unavailable} onFollow={onFollow} />
          ) : (
            <Markdown source={view.body} unavailable={unavailable} />
          )}

          {isHead ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <button className="btn btn-secondary" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? "Hide history" : `History (${history.length})`}
              </button>
              {history.length > 1 && history[0]!.via === "agent" ? (
                <button className="btn btn-secondary" onClick={() => act(() => takeBackFn({ data: { slug: view.slug, version: history[0]!.version } }), "Took back the agent's last edit.")}>
                  Take back the agent's last edit
                </button>
              ) : null}
              <label className="ml-auto flex items-center gap-2 text-body text-mute">
                <input type="checkbox" checked={view.in_digest} onChange={(e) => act(() => setInDigestFn({ data: { slug: view.slug, value: e.target.checked } }))} />
                Load into every agent run
              </label>
            </div>
          ) : null}
        </Panel>

        {showHistory ? (
          <Panel title="History" aside={`${history.length} versions`}>
            <ul>
              {history.map((h) => (
                <li key={h.version} className="flex flex-wrap items-baseline justify-between gap-2 border-t border-line py-1.5 first:border-t-0">
                  <Link to="/notes" search={{ slug: view.slug, version: h.version }} className={`link ${h.version === view.version ? "font-semibold text-or" : ""}`}>
                    Version {h.version}
                  </Link>
                  <span className="flex items-baseline gap-3 text-small text-mute">
                    <span>
                      {writer(h.via)}
                      {h.note ? ` · ${h.note}` : ""} · <Ago iso={h.created_at} />
                    </span>
                    {h.version !== history[history.length - 1]!.version ? (
                      <button
                        className="btn btn-quiet btn-sm"
                        title="Undo what this version changed, and keep every edit since"
                        onClick={() => act(() => takeBackFn({ data: { slug: view.slug, version: h.version } }), `Took back version ${h.version}.`)}
                      >
                        take back
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {diff ? (
              <>
                <h3 className="cond mt-4 mb-1 text-small font-semibold text-mute">What version {view.version} changed</h3>
                <pre className="overflow-x-auto rounded-sm border border-line bg-well p-3 text-small leading-relaxed">
                  {diff.split("\n").map((line, i) => (
                    <span key={i} className={line.startsWith("+") ? "text-or" : line.startsWith("-") ? "text-dim line-through" : "text-mute"}>
                      {line}
                      {"\n"}
                    </span>
                  ))}
                </pre>
              </>
            ) : null}
          </Panel>
        ) : null}
      </div>

      <Panel title="Connections">
        <LinkList title="Links here" pages={backlinks} />
        <LinkList title="Links to" pages={linksOut} />
        {missing.length > 0 ? (
          <section className="mt-4">
            <h4 className="cond border-b border-line pb-1 text-small font-semibold text-mute">Not written yet</h4>
            <ul className="mt-1 text-small text-dim">
              {missing.map((m) => (
                <li key={m} className="py-0.5">
                  {m}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="mt-4 text-small">
          <Link to="/notes" search={{ view: "graph", slug: view.slug }} className="link">
            See it on the graph
          </Link>
        </p>
      </Panel>
    </div>
  );
}

type View = NonNullable<Data["page"]>["view"];
/** File saves remain drafts; give each group its own local review command. */
function pageSaveProblem(err: unknown, slug: string, command: string | null): string {
  const message = err instanceof Error ? err.message : String(err);
  if ((command || /^(days|weeks|topics)\//.test(slug)) && /file session|saved draft|files-status|file step|published file|file edit/i.test(message)) {
    const helper = slug.startsWith("topics/") ? "lor-topic" : "lor-journal";
    return `This note has a file edit to review. Keep your text here and run ${command ?? `${helper} review ${slug}`} locally.`;
  }
  return message;
}

type SaveState = "saved" | "unsaved" | "saving" | "clash" | "error";
interface Head {
  version: number;
  body: string;
  via: string;
  authors: number[];
}
type Pick = "mine" | "theirs" | "both";

/**
 * The page as you write it. Saves a moment after you stop typing (a run of typing is one
 * version). When someone else wrote meanwhile, their edit and yours are merged line by
 * line; only the passages you both changed are put to you.
 */
function LiveBody({ view, fileCommand, authors, pages, unavailable, onFollow }: { view: View; fileCommand: string | null; authors: number[]; pages: Page[]; unavailable: (slug: string) => boolean; onFollow: (slug: string, label: string | null) => void }) {
  const router = useRouter();
  const refreshRefusal = useContext(RefreshRefusal);
  const { version: requestedVersion } = Route.useSearch();
  const navigate = useNavigate({ from: "/notes" });
  const base = useRef(view.head_version);
  /** The text of the base version: what both your typing and any other edit started from. */
  const saved = useRef(view.body);
  const current = useRef(view.body);
  const marks = useRef(authors);
  const timer = useRef<number | undefined>(undefined);
  const inflight = useRef<Promise<void> | null>(null);
  const attempt = useRef<{ slug: string; base: number; body: string; operationId: string } | null>(null);
  // A known stale refusal needs a comparison, not a replay. Retain its text
  // until that comparison so an undo to the old base remains deliberate.
  const comparison = useRef<string | null>(null);
  // A read can only change the editor until a newer read, write or head wins.
  const readGeneration = useRef(0);
  const [state, setState] = useState<SaveState>("saved");
  const [problem, setProblem] = useState<string | null>(null);
  const [merged, setMerged] = useState<string | null>(null);
  const [clash, setClash] = useState<{ merge: Merge; head: Head; picks: (Pick | null)[] } | null>(null);
  const [external, setExternal] = useState({ text: view.body, n: 0, authors });
  const clashOpen = useRef(false);
  clashOpen.current = clash !== null;
  const targets = useMemoPages(pages);

  const schedule = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 1200);
  };

  const show = (text: string, head: Head) => {
    marks.current = carry(head.authors, head.body, text, 0);
    setExternal((e) => ({ text, n: e.n + 1, authors: marks.current }));
  };

  /** Bring a newer version in under what is typed here. */
  const mergeWith = (head: Head) => {
    if (head.version <= base.current) return;
    // A different head cannot settle a lost reply. Retry the exact operation
    // before merging so its receipt can establish the true base.
    if (attempt.current && attempt.current.body !== head.body) return;
    const submitted = attempt.current?.body ?? comparison.current ?? undefined;
    attempt.current = null;
    comparison.current = null;
    readGeneration.current++;
    const m = mergeDraft(saved.current, current.current, head.body, submitted);
    const who = head.via === "agent" ? "the agent's" : "another";
    if (m.text === null) {
      clashOpen.current = true;
      setClash({ merge: m, head, picks: m.chunks.filter((c) => c.kind === "conflict").map(() => null) });
      setState("clash");
      return;
    }
    const mine = m.text !== head.body;
    base.current = head.version;
    saved.current = head.body;
    current.current = m.text;
    show(m.text, head);
    if (mine) {
      setMerged(head.body === submitted ? "Earlier draft saved. Saving your newer text." : `Merged with ${who} edit.`);
      setState("unsaved");
      schedule();
    } else {
      setState("saved");
    }
  };

  const reread = async () => {
    if (inflight.current || clashOpen.current) return;
    const generation = ++readGeneration.current;
    try {
      const head = await pageHeadFn({ data: { slug: view.slug } });
      if (generation !== readGeneration.current) return;
      mergeWith(head);
      if (attempt.current || comparison.current !== null) return;
      if (head.version <= base.current && !clashOpen.current) {
        setState(current.current === saved.current ? "saved" : "unsaved");
      }
      setProblem(null);
    } catch (err) {
      if (generation !== readGeneration.current) return;
      setState("error");
      setProblem(pageSaveProblem(err, view.slug, fileCommand));
    }
  };

  const write = async (body: string) => {
    setState("saving");
    const input = attempt.current ?? { slug: view.slug, base: base.current, body, operationId: crypto.randomUUID() };
    let r: Awaited<ReturnType<typeof savePageFn>>;
    try {
      r = await savePageFn({ data: input });
    } catch (err) {
      // Only a missing write outcome makes publication uncertain. A failed
      // follow-up read must never relatch a definitely refused request.
      attempt.current = input;
      setState("error");
      setProblem(pageSaveProblem(err, view.slug, fileCommand));
      return;
    }
    if (r.status !== "saved") {
      if (r.status === "pending") attempt.current = input;
      if (r.status === "refused" && r.code === "stale-base") {
        // A stale retry found no receipt. Release the request before reading;
        // later reads can compare it even if this immediate read fails.
        attempt.current = null;
        comparison.current ??= input.body;
        try {
          const head = await pageHeadFn({ data: { slug: view.slug } });
          if (head.version > base.current) {
            mergeWith(head);
            return;
          }
        } catch (err) {
          setState("error");
          setProblem(pageSaveProblem(err, view.slug, fileCommand));
          return;
        }
      }
      // A fresh, refused draft was never published. A refused retry
      // during an outage says nothing about the earlier lost reply.
      setState("error");
      setProblem(pageSaveProblem(r.message, view.slug, fileCommand));
      if (r.code === "topic-writer-unavailable" && (possibleTopicMember(view.slug) || /^(days|weeks)\//.test(view.slug))) refreshRefusal(view.slug);
      return;
    }
    base.current = r.version;
    saved.current = input.body;
    attempt.current = null;
    comparison.current = null;
    setProblem(null);
    if (current.current === input.body) {
      setState("saved");
      // A link to what was the head is historical after this save. Keep
      // editing the current page instead of switching to the old version.
      if (requestedVersion !== undefined && router.state.location.pathname === "/notes" &&
          router.state.location.search.slug === view.slug && router.state.location.search.version === requestedVersion) {
        void navigate({ replace: true, search: { slug: view.slug, history: true } });
      } else void router.invalidate();
    } else {
      setState("unsaved");
      schedule();
    }
  };

  const save = async () => {
    window.clearTimeout(timer.current);
    if (inflight.current) return inflight.current;
    if (clashOpen.current) return;
    // Even an undo back to the saved bytes settles a pending change.
    readGeneration.current++;
    if (!attempt.current && current.current === saved.current) {
      if (comparison.current !== null) return reread();
      setState("saved");
      return;
    }
    inflight.current = write(current.current).finally(() => { inflight.current = null; });
    return inflight.current;
  };

  // Keep the editor and its merge base mounted through navigation. A failed
  // save, a conflict or typing during the write must stay here for resolution.
  const pending = () => !!inflight.current || attempt.current !== null || comparison.current !== null || clashOpen.current || current.current !== saved.current;
  useBlocker({
    enableBeforeUnload: pending,
    shouldBlockFn: async () => {
      if (!pending()) return false;
      await save();
      return pending();
    },
  });

  const settle = () => {
    if (!clash || clash.picks.some((p) => p === null)) return;
    const text = join(clash.merge.chunks, (c, i) => (clash.picks[i] === "mine" ? c.mine : clash.picks[i] === "theirs" ? c.theirs : [...c.mine, ...c.theirs]));
    base.current = clash.head.version;
    saved.current = clash.head.body;
    current.current = text;
    show(text, clash.head);
    clashOpen.current = false;
    setClash(null);
    setState("unsaved");
    void save();
  };

  // A newer version arrived with the page (the agent, a take-back, another window).
  useEffect(() => {
    if (!inflight.current && !clashOpen.current) mergeWith({ version: view.head_version, body: view.body, via: view.via, authors });
  }, [view.head_version]);

  // Coming back to the tab is when an agent edit is most likely waiting.
  useEffect(() => {
    const onFocus = () => {
      // A failed loader replaces the route, which would discard this draft. Read
      // the head in place while dirty; a refused read leaves the editor mounted.
      if (inflight.current || clashOpen.current) return;
      if (pending()) void reread();
      else void router.invalidate();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      readGeneration.current++;
      window.removeEventListener("focus", onFocus);
      window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-small text-mute" aria-live="polite">
        <span>{state === "saving" ? "Saving…" : state === "unsaved" ? "Not saved yet" : state === "error" ? `Not saved. ${problem}` : state === "clash" ? "Not saved" : "Saved"}</span>
        {state === "error" || state === "unsaved" ?
          <span className="flex gap-2">
            {state === "error" ? <button className="btn btn-secondary btn-sm" onClick={() => void reread()}>Reread current page</button> : null}
            <button className="btn btn-secondary btn-sm" onClick={() => void save()}>{state === "error" ? "Try saving again" : "Save now"}</button>
          </span>
          : state === "saved" ? <span>Edit in place · autosave on</span> : null}
      </div>
      {clash ? <Clash clash={clash} onPick={(i, p) => setClash({ ...clash, picks: clash.picks.map((x, n) => (n === i ? p : x)) })} onDone={settle} /> : null}
      {merged && !clash ? (
        <p role="status" className="row-sel mb-3 flex items-center justify-between rounded-sm px-3 py-1.5 text-small">
          {merged}
          <button className="btn btn-quiet btn-sm" onClick={() => setMerged(null)}>
            dismiss
          </button>
        </p>
      ) : null}
      <NoteEditor
        labelledBy="note-title"
        initial={view.body}
        authors={authors}
        external={external}
        readOnly={clash !== null}
        pages={targets}
        unavailable={unavailable}
        hideAuthors={unavailable(view.slug)}
        onChange={(text) => {
          current.current = text;
          // Acknowledging this write schedules any newer text. A lost reply
          // must leave both versions available without an automatic retry.
          if (inflight.current || attempt.current) return;
          setState("unsaved");
          schedule();
        }}
        onFollow={onFollow}
        onSave={() => void save()}
      />
      <p className="mt-3 text-small text-mute">
        Type <code>[[</code> to link a page.
        {authors.some(Boolean) ? <span className="ml-3 border-l-2 border-cy/55 pl-1.5">Lines edited by the agent</span> : null}
      </p>
    </div>
  );
}

/** The passages both you and someone else changed, one choice each. Everything else is already merged. */
function Clash({ clash, onPick, onDone }: {
  clash: { merge: Merge; head: Head; picks: (Pick | null)[] };
  onPick: (i: number, p: Pick) => void;
  onDone: () => void;
}) {
  const theirs = clash.head.via === "agent" ? "The agent's" : "The other edit";
  const conflicts = clash.merge.chunks.filter((c): c is Extract<Merge["chunks"][number], { kind: "conflict" }> => c.kind === "conflict");
  const block = (lines: string[]) => <pre className="font-sans text-body whitespace-pre-wrap">{lines.join("\n") || "(removed)"}</pre>;
  return (
    <section className="mb-4 rounded-sm border border-or/50 bg-or/5 p-3" aria-label="Settle the clash">
      <p className="mb-3 text-body">
        {clash.head.via === "agent" ? "The agent" : "Someone else"} changed this page while you were writing. Everything else is merged;{" "}
        {conflicts.length === 1 ? "one passage was" : `${conflicts.length} passages were`} changed by both of you.
      </p>
      {conflicts.map((c, i) => (
        <div key={i} className="mb-3 border-t border-line pt-2">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <h4 className="cond mb-1 text-small font-semibold text-mute">Yours</h4>
              {block(c.mine)}
            </div>
            <div>
              <h4 className="cond mb-1 text-small font-semibold text-cy">{theirs}</h4>
              {block(c.theirs)}
            </div>
          </div>
          <div className="mt-2 flex gap-2">
            {(["mine", "theirs", "both"] as const).map((p) => (
              <button key={p} className="btn btn-secondary btn-sm" aria-pressed={clash.picks[i] === p} onClick={() => onPick(i, p)}>
                {p === "mine" ? "Keep yours" : p === "theirs" ? `Keep ${theirs.toLowerCase()}` : "Keep both"}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button className="btn btn-primary" disabled={clash.picks.some((p) => p === null)} onClick={onDone}>
        Done
      </button>
    </section>
  );
}

function useMemoPages(pages: Page[]) {
  const key = pages.map((p) => `${p.slug}\t${p.title}`).join("\n");
  const ref = useRef<{ key: string; list: { slug: string; title: string }[] }>({ key: "", list: [] });
  if (ref.current.key !== key) ref.current = { key, list: pages.map((p) => ({ slug: p.slug, title: p.title })) };
  return ref.current.list;
}
