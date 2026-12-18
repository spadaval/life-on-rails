import { useState } from "react";
import { createFileRoute, Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { Ago } from "../components/Ago.js";
import { Empty, PageHead, Panel } from "../components/ui.js";
import { createNotebookFileFn, getNotebookFilesFn } from "../server/functions/notebookFiles.js";
import { GlobalActions } from "./__root.js";

export const Route = createFileRoute("/notebook-files")({
  validateSearch: (search): { file?: string } => typeof search.file === "string" ? { file: search.file } : {},
  loaderDeps: ({ search }) => ({ id: search.file }),
  loader: ({ deps }) => getNotebookFilesFn({ data: deps }),
  component: NotebookFiles,
});

const messages = {
  disabled: "File access is off. You can still use your LoR pages.",
  unavailable: "Can’t open the Notebook folder. Check the folder and its permissions.",
  missing: "Can’t read this file. It may have moved or changed.",
  encoding: "Can’t read this file as UTF-8 text.",
  large: "Notebook files can be up to 1 MiB.",
  name: "Use a short file name without a leading dot, slashes or control characters.",
  body: "Enter a note in plain text.",
  conflict: "That file already exists. Choose another name.",
};

function NotebookFiles() {
  const data = Route.useLoaderData();
  const navigate = useNavigate({ from: "/notebook-files" });
  const [filter, setFilter] = useState("");
  const [creating, setCreating] = useState(false);
  const query = filter.trim().toLowerCase();
  const matches = "files" in data ? data.files.filter((file) => file.name.toLowerCase().includes(query)) : [];
  const note = "files" in data && data.note;

  return (
    <div className="space-y-5 pb-4">
      <PageHead title="Notebook files" sub="Holocron">
        <GlobalActions />
      </PageHead>
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/notes" className="btn btn-secondary min-h-11">LoR pages</Link>
        {note && !creating ? (
          <Link to="/notebook-files" search={{}} className="btn btn-secondary min-h-11 lg:hidden">All files</Link>
        ) : null}
        {"files" in data && !creating ? (
          <button className="btn btn-primary min-h-11" onClick={() => setCreating(true)}>New file</button>
        ) : null}
      </div>
      {creating ? (
        <Capture
          onCancel={() => setCreating(false)}
          onSaved={(id) => {
            setFilter("");
            setCreating(false);
            void navigate({ search: { file: id }, ignoreBlocker: true });
          }}
        />
      ) : "error" in data ? (
        <Empty>{messages[data.error]}</Empty>
      ) : (
        <div className={note ? "grid items-start gap-[22px] lg:grid-cols-[320px_minmax(0,1fr)]" : "max-w-3xl"}>
          <Panel className={note ? "hidden lg:sticky lg:top-4 lg:block" : ""} bodyClass={note ? "max-h-[calc(100dvh-2rem)] overflow-y-auto" : ""}>
            {data.files.length ? (
              <>
                <input
                  type="search" className="input mb-3 min-h-11" aria-label="Find by file name" placeholder="Find by file name"
                  value={filter} onChange={(event) => setFilter(event.target.value)}
                />
                {matches.length ? (
                  <ul className="-mx-2 divide-y divide-line">
                    {matches.map((file) => (
                      <li key={file.id}>
                        <Link
                          to="/notebook-files" search={{ file: file.id }} preload={false}
                          className="flex min-h-11 items-baseline justify-between gap-3 px-2 py-3 hover:bg-raised"
                          activeProps={{ className: "row-sel" }}
                        >
                          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={file.name}>{file.name}</span>
                          <span className="shrink-0 text-small text-mute"><Ago iso={file.modified} /></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <Empty>No file names match.</Empty>}
              </>
            ) : <Empty>No Markdown files in this folder yet.</Empty>}
          </Panel>
          {note ? (
            note.error ? <Empty>{messages[note.error]}</Empty> : (
              <Panel framed className="min-w-0">
                <h2 className="text-lead font-semibold [overflow-wrap:anywhere]">{note.name}</h2>
                <p className="mb-4 text-small text-mute">Read only · Updated <Ago iso={note.modified} /></p>
                {/* The wiki renderer and editor resolve links. Files are untrusted source text. */}
                <div className="max-w-[72ch] leading-7 whitespace-pre-wrap [overflow-wrap:anywhere]">{note.body}</div>
                {!note.body && <Empty>This file is empty.</Empty>}
              </Panel>
            )
          ) : null}
        </div>
      )}
    </div>
  );
}

function Capture({ onCancel, onSaved }: { onCancel: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = !!(name || body);
  const discard = () => !dirty || window.confirm("Discard this unsaved note?");
  useBlocker({ disabled: !dirty, shouldBlockFn: () => saving || !discard() });

  async function save() {
    setSaving(true);
    setError("");
    try {
      const result = await createNotebookFileFn({ data: { name, body } });
      if (result.error) setError(messages[result.error]);
      else onSaved(result.id);
    } catch {
      setError("Couldn’t confirm the save. Check the file list before trying again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel framed title="New Markdown file" className="max-w-3xl">
      <form className="space-y-4" method="post" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label className="block">
          File name <span className="text-small text-mute">(.md added automatically)</span>
          <input autoFocus required className="input mt-1 block min-h-11 w-full" value={name} disabled={saving} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="block">
          Note
          <textarea required className="input mt-1 block w-full leading-6" rows={9} value={body} disabled={saving} onChange={(event) => setBody(event.target.value)} />
        </label>
        {error && <p role="alert" className="text-bad">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-primary min-h-11" disabled={saving || !name.trim() || !body.trim()}>{saving ? "Saving…" : "Create file"}</button>
          <button type="button" className="btn btn-quiet min-h-11" disabled={saving} onClick={() => { if (discard()) onCancel(); }}>Cancel</button>
        </div>
      </form>
    </Panel>
  );
}
