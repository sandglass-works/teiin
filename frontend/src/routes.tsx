import type { RouteObject } from "react-router";
import { createEntryAction, entryLoader, withdrawAction } from "./entries.ts";
import ErrorPage from "./ErrorPage.tsx";
import { createEventAction, eventLoader, manageAction, manageLoader } from "./events.ts";
import Layout, { FirstLoad } from "./Layout.tsx";
import CreateEventPage from "./pages/CreateEventPage.tsx";
import EntryPage from "./pages/EntryPage.tsx";
import EventPage from "./pages/EventPage.tsx";
import ManagePage from "./pages/ManagePage.tsx";
import { PATHS } from "./paths.ts";

export const routes: RouteObject[] = [
  {
    Component: Layout,
    ErrorBoundary: ErrorPage,
    HydrateFallback: FirstLoad,
    children: [
      { path: PATHS.createEvent, Component: CreateEventPage, action: createEventAction },
      { path: PATHS.event, Component: EventPage, loader: eventLoader, action: createEntryAction },
      { path: PATHS.manage, Component: ManagePage, loader: manageLoader, action: manageAction },
      { path: PATHS.entry, Component: EntryPage, loader: entryLoader, action: withdrawAction },
    ],
  },
];
