import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

type GetRouterOptions = {
  history?: RouterHistory;
};

export function getRouter(options: GetRouterOptions = {}) {
  return createRouter({
    history: options.history,
    routeTree,
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
