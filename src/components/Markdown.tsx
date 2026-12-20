import { useMemo } from "react";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import { replaceWikiLinks } from "../shared/wiki.js";

// Raw HTML stays off: pages can carry text that came from email or the web.
const md = new MarkdownIt({ html: false, linkify: true, breaks: false }).use(footnote as unknown as (md: InstanceType<typeof MarkdownIt>) => void);

const enc = encodeURIComponent;

/**
 * Pages are plain markdown with two conventions the server does not parse:
 * [[slug]] links and footnote citations. Turn both into links for reading.
 */
export function linkify(source: string, unavailable?: (slug: string) => boolean): string {
  const lines = source.split("\n").map((line) => {
    const def = /^\[\^([^\]\s]+)\]:\s*(.*)$/.exec(line);
    if (!def) return line;
    const [, key, rest] = def;
    const target = rest!
      .replace(/^mail:([A-Za-z0-9]+)/, (_m, id: string) => `[mail:${id}](https://mail.google.com/mail/u/0/#all/${id})`)
      .replace(/^obs:([0-9a-f-]{36})/, (_m, id: string) => `[obs:${id.slice(0, 8)}](/?obs=${id})`)
      .replace(/^thread:(\S+)/, (_m, id: string) => `[thread:${id}](t3-thread://v1/${id})`)
      .replace(/^url:(\S+)/, (_m, url: string) => `[${url}](${url})`);
    return `[^${key}]: ${target}`;
  });
  return replaceWikiLinks(lines.join("\n"), (slug, label) => unavailable?.(slug) ? label ?? slug : `[${label ?? slug}](/notes?slug=${enc(slug)})`);
}

/** Sources fold away under the page: they are for checking, not reading. */
function foldSources(html: string): string {
  const count = (html.match(/<li id="fn/g) ?? []).length;
  return html
    .replace('<hr class="footnotes-sep">', "")
    .replace('<section class="footnotes">', `<details class="footnotes"><summary>Sources (${count})</summary>`)
    .replace(/<\/section>\s*$/, "</details>");
}

export function Markdown({ source, unavailable }: { source: string; unavailable?: (slug: string) => boolean }) {
  const html = useMemo(() => foldSources(md.render(linkify(source, unavailable))), [source, unavailable]);
  return <div className="prose-lor" dangerouslySetInnerHTML={{ __html: html }} />;
}
