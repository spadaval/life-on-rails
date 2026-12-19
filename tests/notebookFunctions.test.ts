import { beforeEach, expect, test, vi } from "vitest";

const fns = vi.hoisted(() => ({
  get: vi.fn(), create: vi.fn(), check: vi.fn(), header: vi.fn(), csrf: vi.fn(() => ({ csrf: true })),
}));
// Exercise the real validator and handler, retaining the transport's declared
// method and middleware. HTTP CSRF enforcement is also checked on the fixture.
vi.mock("@tanstack/react-start", () => ({
  createCsrfMiddleware: fns.csrf,
  createServerFn: (options: unknown) => {
    const fn = {
      options, middlewares: [] as unknown[],
      middleware(middlewares: unknown[]) { fn.middlewares = middlewares; return fn; },
      validator(schema: { parse: (data: unknown) => unknown }) {
        return { handler: (handler: (input: { data: unknown }) => unknown) => Object.assign(
          (input: { data: unknown }) => handler({ data: schema.parse(input.data) }),
          { options, middlewares: fn.middlewares },
        ) };
      },
    };
    return fn;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: fns.header }));
vi.mock("../src/server/notebookFiles.js", () => ({ getNotebookFiles: fns.get, createNotebookFile: fns.create, checkNotebookFile: fns.check }));

beforeEach(() => vi.clearAllMocks());

test("reads are private GETs and create/check are validated, private CSRF-protected POSTs", async () => {
  vi.stubEnv("SSR", true);
  vi.resetModules();
  try {
    const { getNotebookFilesFn, createNotebookFileFn, checkNotebookFileFn } = await import("../src/server/functions/notebookFiles.js");
    const input = { name: "Fiction", body: "Fictional text\r\n" };
    for (const [fn, helper] of [[createNotebookFileFn, fns.create], [checkNotebookFileFn, fns.check]] as const) {
      expect({ ...fn }).toMatchObject({ options: { method: "POST" }, middlewares: [{ csrf: true }] });
      helper.mockResolvedValueOnce({ match: "match", id: "opaque", git: "off" });
      expect(await fn({ data: { ...input, path: "/ignored" } } as never)).toEqual({ match: "match", id: "opaque", git: "off" });
      expect(helper).toHaveBeenLastCalledWith(input);
      expect(fns.header).toHaveBeenLastCalledWith("Cache-Control", "private, no-store");
      expect(() => fn({ data: { name: input.name } } as never)).toThrow();
    }
    expect({ ...getNotebookFilesFn }).toMatchObject({ options: { method: "GET" } });
    await getNotebookFilesFn({ data: { id: "opaque" } });
    expect(fns.get).toHaveBeenLastCalledWith("opaque");
    expect(fns.header).toHaveBeenLastCalledWith("Cache-Control", "private, no-store");
  } finally {
    vi.unstubAllEnvs();
  }
});
