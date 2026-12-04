// Tasks merged into Goals (lor-rn0a): a project's tasks sit on its card, the rest under One-offs / Admin.
// This route stays only so an old link or bookmark lands somewhere: `/tasks?id=` opens that task on Goals.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/tasks")({
  validateSearch: (search: Record<string, unknown>): { id?: string } => (search.id !== undefined && search.id !== null && search.id !== "" ? { id: String(search.id) } : {}),
  beforeLoad: ({ search }) => {
    // The whole search goes along: the task to open, and the root's own params (the test server's clock and data, quick add).
    throw redirect({ to: "/goals", search, replace: true });
  },
});
