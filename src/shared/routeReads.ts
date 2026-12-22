/** One last successful read per route, owned by a router, never shared between SSR requests.
 * Returning it on a failed refresh keeps the mounted editor and its in-memory identity alive.
 * Keys prevent showing another day's or another query's data after deliberate navigation.
 */
export class RouteReads {
  private last = new Map<string, { key: string; data: object }>();
  private latest = new Map<string, number>();
  /** Hydrated data seeds an empty browser router, without overwriting a newer loader result. */
  seed<T extends object>(slot: string, key: string, data: T & { readError: boolean }) {
    if (!data.readError && !this.last.has(slot)) this.last.set(slot, { key, data });
  }
  async load<T extends object>(slot: string, key: string, read: () => Promise<T>): Promise<T & { readError: boolean }> {
    const attempt = (this.latest.get(slot) ?? 0) + 1;
    this.latest.set(slot, attempt);
    try {
      const data = { ...await read(), readError: false };
      if (this.latest.get(slot) === attempt) this.last.set(slot, { key, data });
      return data;
    } catch (error) {
      const previous = this.last.get(slot);
      if (!previous || previous.key !== key) throw error;
      return { ...previous.data as T, readError: true };
    }
  }
}
