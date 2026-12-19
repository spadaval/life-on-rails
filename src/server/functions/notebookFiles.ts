import { createCsrfMiddleware, createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { checkNotebookFile, createNotebookFile, getNotebookFiles } from "../notebookFiles.js";
import { notebookDraftKey } from "../notebookDraftKey.js";

export const getNotebookDraftKeyFn = createServerFn({ method: "POST" })
  .middleware(import.meta.env.SSR ? [createCsrfMiddleware()] : [])
  .handler(() => {
    setResponseHeader("Cache-Control", "private, no-store");
    return notebookDraftKey();
  });

export const getNotebookFilesFn = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().optional() }))
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return getNotebookFiles(data.id);
  });

export const createNotebookFileFn = createServerFn({ method: "POST" })
  .middleware(import.meta.env.SSR ? [createCsrfMiddleware()] : [])
  .validator(z.object({ name: z.string(), body: z.string() }))
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return createNotebookFile(data);
  });

export const checkNotebookFileFn = createServerFn({ method: "POST" })
  .middleware(import.meta.env.SSR ? [createCsrfMiddleware()] : [])
  .validator(z.object({ name: z.string(), body: z.string() }))
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return checkNotebookFile(data);
  });
