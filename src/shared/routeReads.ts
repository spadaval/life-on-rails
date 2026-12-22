type Snapshot = { key: string; data: object };

/** Keep the visible result and last successful load per route on this router only.
 * Returning it on a failed refresh keeps the mounted editor and its in-memory identity alive.
 * Keys prevent showing another day's or another query's data after deliberate navigation.
 */
export class RouteReads {
  private last = new Map<string, Snapshot>();
  private visible = new Map<string, Snapshot>();
  private latest = new Map<string, number>();
  // Hydration or a cached view can show A while B is the latest successful load.
  // Keep them separate so a late render cannot overwrite B.
  seed<T extends object>(slot: string, key: string, data: T & { readError: boolean }) {
    this.visible.set(slot, { key, data });
  }
  async load<T extends object>(slot: string, key: string, read: () => Promise<T>): Promise<T & { readError: boolean }> {
    const attempt = (this.latest.get(slot) ?? 0) + 1;
    this.latest.set(slot, attempt);
    try {
      const data = { ...await read(), readError: false };
      if (this.latest.get(slot) === attempt) this.last.set(slot, { key, data });
      return data;
    } catch (error) {
      const loaded = this.last.get(slot);
      const previous = loaded?.key === key ? loaded : this.visible.get(slot);
      if (!previous || previous.key !== key) throw error;
      return { ...previous.data as T, readError: true };
    }
  }
}
