interface Edit { via: string; note?: string | null }

/** The editor can replace its own latest unannotated version while typing.
 * Publication and recovery must apply the same rule, including clock reversal. */
export function canAmendPage(head: Edit, next: Edit, elapsedMs: number): boolean {
  return head.via === "ui" && !head.note && next.via === "ui" && !next.note &&
    elapsedMs >= 0 && elapsedMs < 10 * 60_000;
}
