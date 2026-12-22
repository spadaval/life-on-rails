import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RouteReads } from "./shared/routeReads.js";

export function getRouter() {
  const router = createRouter({
    routeTree,
    context: { reads: new RouteReads() },
    scrollRestoration: true,
  });
  return router;
}
