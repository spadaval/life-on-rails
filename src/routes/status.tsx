import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Ago } from "../components/Ago.js";
import { partitionWork, useAssistantData } from "../components/assistantClient.js";
import { pct } from "../components/format.js";
import { PageHead, Panel } from "../components/ui.js";
import { getCaptureStatus } from "../server/functions/cockpit.js";
import { healthLine, phoneSilentMs } from "../shared/phoneSilence.js";
import { GlobalActions } from "./__root.js";

export const Route = createFileRoute("/status")({
  loader: () => getCaptureStatus(),
  component: Status,
});

const STATE: Record<string, { text: string; className: string }> = {
  ok: { text: "ok", className: "text-mute" },
  stale: { text: "late", className: "text-txt font-medium" },
  error: { text: "failing", className: "text-bad" },
  never: { text: "not run yet", className: "text-dim" },
};

const SOURCE: Record<string, string> = { android: "Phone", gmail: "Mail", calendar: "Calendar", agent: "Agent", manual: "You", google_tasks: "Google Tasks", system: "System" };

const JOB_NOTE: Record<string, string> = {
  channel: "WhatsApp backup channel",
  channel_flags: "Assistant inbox alerts",
};

function Status() {
  const status = Route.useLoaderData();
  const router = useRouter();
  const assistant = useAssistantData({ pollMs: 60_000, silent: true });
  const assistantCounts = assistant.data ? partitionWork(assistant.data.work).counts : null;
  const unwell = status.jobs.filter((j) => j.state === "stale" || j.state === "error");
  const phone = status.sources.find((s) => s.source === "android");
  const health = healthLine(
    status.db ? unwell.map((j) => j.name) : null,
    phoneSilentMs(phone?.lastArrival ?? null, new Date(status.now).getTime()),
  );

  return (
    <div className="space-y-[22px] pb-4">
      <PageHead title="Status" sub={health.ok ? "every sense reporting" : health.text}>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => {
            void router.invalidate();
            void assistant.refresh();
          }}
        >
          Refresh
        </button>
        <GlobalActions />
      </PageHead>

      <Panel>
        <dl className="grid gap-x-10 gap-y-3 text-body md:grid-cols-[auto_1fr_auto_1fr]">
          <dt className="cond text-small font-semibold text-mute">Database</dt>
          <dd className={status.db ? "" : "text-bad"}>{status.db ? "Up, on this box's socket" : "Down"}</dd>
          <dt className="cond text-small font-semibold text-mute">Google</dt>
          <dd>
            {status.google.state === "ok" ? (
              <>
                Signed in
                <span className="block text-small text-dim">{status.google.scopes.map((x) => x.replace("https://www.googleapis.com/auth/", "")).join(" · ")}</span>
              </>
            ) : (
              <span className="text-bad">
                {status.google.state === "not-configured" ? "Not set up" : "Sign-in needed"}
                <span className="block text-small text-mute">
                  {status.google.detail}. Run <code className="bg-raised px-1">pnpm google:auth</code> in the repo.
                </span>
              </span>
            )}
          </dd>
          <dt className="cond text-small font-semibold text-mute">Mail</dt>
          <dd>
            {status.mail.configured ? (
              <>
                {status.mail.queued_threads} waiting for the mail run
                <span className="block text-small text-dim">
                  Checked <Ago iso={status.mail.last_check_at} />
                </span>
              </>
            ) : (
              <span className="text-mute">
                Not set up. Run <code className="bg-raised px-1">pnpm google:auth --mail</code> in the repo.
              </span>
            )}
          </dd>
          <dt className="cond text-small font-semibold text-mute">Assistant</dt>
          <dd>
            <Link to="/assistant" className="link">In-app inbox primary</Link>
            <span className="text-mute"> · WhatsApp available as backup</span>
            <span className="block text-small text-dim">
              {assistantCounts && assistant.data
                ? `${assistantCounts.open} open in queue (${assistantCounts.needsYou} waiting, ${assistantCounts.proposed} proposed, ${assistantCounts.runnable} runnable) · ${assistant.data.unread} unread`
                : "Briefs, flags and replies land in Assistant."}
            </span>
          </dd>
        </dl>
      </Panel>

      <Panel title="Today so far" aside="over the waking time that has passed">
        <dl className="grid gap-x-6 gap-y-3 text-body md:grid-cols-[auto_1fr]">
          <dt className="cond text-small font-semibold text-mute">Time accounted for</dt>
          <dd>
            <span className="font-medium">{status.today.coverage !== null ? pct(status.today.coverage) : "Not measured until the phone reports activity"}</span>
            <span className="block text-small text-mute">How much of the waking day so far has a counted block, from any source.</span>
          </dd>
        </dl>
      </Panel>

      <div className="grid items-start gap-[22px] xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Jobs" aside={`${status.jobs.length}`}>
          <table className="w-full text-left text-body">
            <thead>
              <tr className="cond border-b border-line text-small text-dim">
                <th className="py-2 pr-4 font-medium">Job</th>
                <th className="py-2 pr-4 font-medium">Runs</th>
                <th className="py-2 pr-4 font-medium">State</th>
                <th className="py-2 text-right font-medium">Last ok</th>
              </tr>
            </thead>
            <tbody>
              {status.jobs.map((j) => (
                <tr key={j.name} className="border-b border-line align-top last:border-b-0">
                  <td className="py-2 pr-4 font-medium">
                    {j.name}
                    {JOB_NOTE[j.name] ? <span className="block text-small font-normal text-dim">{JOB_NOTE[j.name]}</span> : null}
                    {j.lastError ? <span className="block text-small font-normal text-bad">{j.lastError}</span> : null}
                  </td>
                  <td className="py-2 pr-4 text-mute">{j.schedule}</td>
                  <td className={`py-2 pr-4 ${STATE[j.state]!.className}`}>{STATE[j.state]!.text}</td>
                  <td className="py-2 text-right text-mute">
                    <Ago iso={j.lastOk} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Sources" aside="what has arrived">
          {status.sources.length === 0 ? <p className="text-dim">Nothing has arrived yet.</p> : null}
          <ul>
            {status.sources.map((s) => (
              <li key={s.source} className="grid grid-cols-[1fr_auto_130px] items-baseline gap-4 border-b border-line py-2 last:border-b-0">
                <span className="font-medium">{SOURCE[s.source] ?? s.source}</span>
                <span className="text-right text-mute">{s.count.toLocaleString("en-US")}</span>
                <span className={`text-right text-small ${s.silent ? "font-medium text-bad" : "text-mute"}`} title={s.silent ? "Silent past its threshold" : undefined}>
                  {s.silent ? "silent · " : null}
                  <Ago iso={s.lastArrival} />
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
