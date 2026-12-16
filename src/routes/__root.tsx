import { type ReactNode, useEffect, useState } from "react";
import { Link, Outlet, createRootRoute, HeadContent, Scripts, retainSearchParams, useNavigate, useRouterState } from "@tanstack/react-router";
import { FixedClockProvider, useNow } from "../components/clock.js";
import { Key, QuickAddDialog, openQuickAdd } from "../components/QuickAdd.js";
import { TimerControl, TimerProvider } from "../components/TimerControl.js";
import { partitionWork, useAssistantData } from "../components/assistantClient.js";
import { healthLine } from "../shared/phoneSilence.js";
import { getShellFn } from "../server/functions/shell.js";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#0c0d12" },
      { title: "Life on Rails" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
  }),
  // The test server's demo controls (src/server/clock.ts, src/server/demo.ts): kept across links, so a tab stays on its clock.
  // On any page, by link only (lor-nde9): `add=` opens quick add with that text typed, `scroll=` scrolls the page that far down.
  validateSearch: (search: Record<string, unknown>): { at?: string; data?: string; add?: string; scroll?: number } => ({
    ...(typeof search.at === "string" ? { at: search.at } : {}),
    ...(typeof search.data === "string" ? { data: search.data } : {}),
    ...(search.add !== undefined && search.add !== null ? { add: String(search.add) } : {}),
    ...(Number.isFinite(Number(search.scroll)) && search.scroll !== "" && search.scroll !== undefined ? { scroll: Number(search.scroll) } : {}),
  }),
  search: { middlewares: [retainSearchParams(["at", "data"])] },
  loader: () => getShellFn(),
  component: RootComponent,
  notFoundComponent: () => <p className="p-6 text-mute">Nothing here.</p>,
});

export type Shell = Awaited<ReturnType<typeof getShellFn>>;

const NAV = [
  { to: "/", label: "Today" },
  { to: "/assistant", label: "Assistant" },
  { to: "/", label: "Time" },
  { to: "/goals", label: "Goals" },
  { to: "/review", label: "Review" },
  { to: "/people", label: "People" },
  { to: "/notes", label: "Notes" },
] as const;

function RootComponent() {
  const shell = Route.useLoaderData();
  const { add, scroll } = Route.useSearch();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const assistant = useAssistantData({ pollMs: 60_000, silent: true });
  const unread = assistant.data?.unread ?? 0;
  const needsYou = assistant.data ? partitionWork(assistant.data.work).counts.needsYou : 0;
  const assistantActive = pathname === "/assistant";
  const badgeCount = unread > 0 ? unread : needsYou;
  const badgeTitle = [
    unread > 0 ? `${unread} unread` : null,
    needsYou > 0 ? `${needsYou} waiting on you` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  useEffect(() => {
    if (scroll) window.scrollTo(0, scroll);
  }, [scroll]);

  return (
    <RootDocument clock={shell.clock}>
      <div className="min-h-dvh md:grid md:grid-cols-[208px_1fr]">
        <aside className="hidden border-r border-frame md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:py-5">
          <Link to="/" className="cond mx-[22px] text-lead font-semibold tracking-[0.1em] text-or">
            Life on Rails
          </Link>
          <p className="mx-[22px] mb-6 text-small text-mute" suppressHydrationWarning>
            <Stamp timezone={shell.timezone} />
          </p>
          <nav className="flex flex-col gap-[3px]" aria-label="Main">
            {NAV.map((n) => (
              <Link
                key={n.label} search={n.to === "/" ? { view: n.label === "Time" ? "time" : undefined } : {}}
                to={n.to}
                className="cond flex h-[34px] items-center px-[22px] text-body font-semibold text-mute hover:text-txt"
                activeProps={{ className: "!bg-or !text-[#1a0d02]" }}
                activeOptions={{ exact: n.to === "/", includeSearch: n.to === "/" }}
              >
                <span>{n.label}</span>
                {n.to === "/assistant" && badgeCount > 0 ? (
                  <span
                    className={`ml-auto font-sans text-small font-semibold tabular-nums ${assistantActive ? "text-[#1a0d02]" : unread > 0 ? "text-or" : "text-mute"}`}
                    title={badgeTitle}
                    data-assistant-nav-badge
                  >
                    {badgeCount}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
          <Health shell={shell} className="mt-auto border-t border-line px-[22px] pt-3.5" />
        </aside>

        <header className="flex items-center gap-1 overflow-x-auto border-b border-frame px-3 md:hidden">
          <Link to="/" className="cond mr-2 py-3 text-body font-semibold tracking-[0.1em] text-or">
            LoR
          </Link>
          {NAV.map((n) => (
            <Link
              key={n.label} search={n.to === "/" ? { view: n.label === "Time" ? "time" : undefined } : {}}
              to={n.to}
              className="cond inline-flex items-center gap-1.5 px-2.5 py-3 text-body font-semibold whitespace-nowrap text-mute"
              activeProps={{ className: "!text-or" }}
              activeOptions={{ exact: n.to === "/", includeSearch: n.to === "/" }}
            >
              <span>{n.label}</span>
              {n.to === "/assistant" && badgeCount > 0 ? (
                <span
                  className={`font-sans text-small font-semibold tabular-nums ${unread > 0 ? "text-or" : "text-mute"}`}
                  title={badgeTitle}
                >
                  {badgeCount}
                </span>
              ) : null}
            </Link>
          ))}
          <Health shell={shell} className="ml-auto py-3 pl-3 whitespace-nowrap" />
        </header>

        <main className="min-w-0 px-4 pb-10 md:px-[30px]">
          <TimerProvider running={shell.running}><Outlet /></TimerProvider>
        </main>
        <QuickAddDialog linked={add} />
      </div>
    </RootDocument>
  );
}

function Stamp({ timezone }: { timezone: string }) {
  const now = useNow(20_000);
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(now)).replace(",", " ·");
}

function Health({ shell, className }: { shell: Shell; className: string }) {
  const { ok, text } = healthLine(shell.unwell, shell.phoneSilentMs);
  return (
    <Link to="/status" className={`block text-small text-mute hover:text-txt ${className}`}>
      <span className={`mr-2 inline-block size-1.5 rounded-full align-[2px] ${ok ? "bg-or" : "bg-bad"}`} />
      {text}
    </Link>
  );
}

/** Add task, search and the timer, on the right of every page head. The timer is the same control on every page, Today included. */
export function GlobalActions() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");

  return (
    <>
      <button className="btn btn-secondary" onClick={openQuickAdd} title="Add a task (q)">
        Add task <Key>q</Key>
      </button>
      <form
        className="hidden lg:block"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) void navigate({ to: "/search", search: { q: q.trim() } });
        }}
      >
        <input className="input w-[300px]" placeholder="Search, or start, log, add, ask…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search everything" />
      </form>
      {/* Narrower, the box is a button to the same search, which opens with its field focused. */}
      <Link to="/search" className="btn btn-secondary lg:hidden" aria-label="Search everything">
        Search
      </Link>
      <TimerControl />
    </>
  );
}

function RootDocument({ children, clock }: Readonly<{ children: ReactNode; clock: string | null }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <FixedClockProvider value={clock}>{children}</FixedClockProvider>
        <Scripts />
      </body>
    </html>
  );
}
