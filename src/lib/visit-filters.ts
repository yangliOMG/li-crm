import { isValidIntentLevel } from "@/lib/intent";
import { startOfDay, DAY_MS, dayString } from "@/lib/visit-time";

export type VisitFilters = {
  q: string;
  intents: number[];
  from: string;
  to: string;
  page: number;
  sort: "asc" | "desc";
  view?: "map";
};

export const EMPTY_FILTERS: VisitFilters = {
  q: "", intents: [], from: "", to: "", page: 1, sort: "desc",
};
export const PAGE_SIZE = 20;

export type PageParams = Record<string, string | string[] | undefined>;

export function positiveInt(value: string | undefined | null, fallback: number) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

export function parseFilters(params: PageParams): VisitFilters {
  function read(key: string) {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  }
  return {
    q: read("q").slice(0, 300),
    intents: [...new Set(read("intent").split(",").map(Number).filter(isValidIntentLevel))].sort(),
    from: read("from"),
    to: read("to"),
    page: positiveInt(read("page"), 1),
    sort: read("sort") === "asc" ? "asc" : "desc",
    view: read("view") === "map" ? "map" : undefined,
  };
}

export function filterParams(filters: VisitFilters) {
  const params = new URLSearchParams();
  if (filters.view) params.set("view", filters.view);
  if (filters.q) params.set("q", filters.q);
  if (filters.intents.length) params.set("intent", filters.intents.join(","));
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.sort === "asc") params.set("sort", "asc");
  if (filters.page > 1) params.set("page", String(filters.page));
  return params.toString();
}

export function withFilters(path: string, filters: VisitFilters) {
  const query = filterParams(filters);
  return query ? path + "?" + query : path;
}

export function recentDates(today: string, days: number) {
  const from = dayString(new Date(startOfDay(today).getTime() - (days - 1) * DAY_MS));
  return { from, to: today };
}
