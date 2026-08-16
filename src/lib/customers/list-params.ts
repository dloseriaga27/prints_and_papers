import type { CustomerStatus, CustomerType } from "@/generated/prisma/enums";

/**
 * Parsing of the customer list's URL parameters.
 *
 * Search, filters, sorting and paging live in the URL so a view can be
 * bookmarked, shared and restored on back-navigation — and so the list stays a
 * server component with no client state.
 *
 * Everything here treats the input as hostile: a hand-edited query string must
 * never produce an unbounded page size or an unindexed sort column.
 */

export const CUSTOMER_SORT_FIELDS = [
  "name",
  "code",
  "type",
  "createdAt",
] as const;

export type CustomerSortField = (typeof CUSTOMER_SORT_FIELDS)[number];

export const SORT_DIRECTIONS = ["asc", "desc"] as const;

export type SortDirection = (typeof SORT_DIRECTIONS)[number];

const CUSTOMER_TYPES: readonly CustomerType[] = [
  "INDIVIDUAL",
  "BUSINESS",
  "GOVERNMENT",
  "WALK_IN",
  "ONLINE",
  "MARKETPLACE",
];

const CUSTOMER_STATUSES: readonly CustomerStatus[] = [
  "ACTIVE",
  "INACTIVE",
  "ARCHIVED",
];

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
/** Longer input is truncated rather than rejected — a paste is not an attack. */
export const MAX_SEARCH_LENGTH = 100;

export type CustomerListParams = {
  /** Trimmed free-text search. Empty string means "no search". */
  search: string;
  type: CustomerType | null;
  /**
   * `null` means the default view: everything except archived. Archived
   * customers are kept for their order history, not for daily use.
   */
  status: CustomerStatus | null;
  /** True when the caller explicitly asked for every status. */
  includeArchived: boolean;
  sort: CustomerSortField;
  direction: SortDirection;
  /** 1-based. */
  page: number;
  pageSize: number;
};

export type RawParams = Record<string, string | string[] | undefined>;

/** First value of a possibly repeated query parameter. */
function single(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function parsePositiveInt(
  value: string | undefined,
  fallback: number,
  max: number,
): number {
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }

  return Math.min(parsed, max);
}

export function parseCustomerListParams(raw: RawParams): CustomerListParams {
  const search = (single(raw["q"]) ?? "").trim().slice(0, MAX_SEARCH_LENGTH);

  const typeParam = single(raw["type"]);
  const type =
    typeParam !== undefined && CUSTOMER_TYPES.includes(typeParam as CustomerType)
      ? (typeParam as CustomerType)
      : null;

  const statusParam = single(raw["status"]);
  const status =
    statusParam !== undefined &&
    CUSTOMER_STATUSES.includes(statusParam as CustomerStatus)
      ? (statusParam as CustomerStatus)
      : null;

  const sortParam = single(raw["sort"]);
  const sort =
    sortParam !== undefined &&
    CUSTOMER_SORT_FIELDS.includes(sortParam as CustomerSortField)
      ? (sortParam as CustomerSortField)
      : "name";

  const directionParam = single(raw["dir"]);
  const direction =
    directionParam !== undefined &&
    SORT_DIRECTIONS.includes(directionParam as SortDirection)
      ? (directionParam as SortDirection)
      : // Newest first is the useful default for a date; alphabetical for text.
        sort === "createdAt"
        ? "desc"
        : "asc";

  return {
    search,
    type,
    status,
    includeArchived: status === "ARCHIVED" || single(raw["status"]) === "ALL",
    sort,
    direction,
    page: parsePositiveInt(single(raw["page"]), 1, 100_000),
    pageSize: parsePositiveInt(
      single(raw["size"]),
      DEFAULT_PAGE_SIZE,
      MAX_PAGE_SIZE,
    ),
  };
}

/**
 * Rebuilds the list URL with some parameters changed.
 *
 * Defaults are omitted so the common URL stays short, and any change other than
 * paging resets to page 1 — staying on page 7 of a new search shows nothing.
 */
export function buildListHref(
  params: CustomerListParams,
  overrides: Partial<CustomerListParams> & { statusAll?: boolean } = {},
): string {
  const merged = { ...params, ...overrides };
  const query = new URLSearchParams();

  if (merged.search !== "") {
    query.set("q", merged.search);
  }

  if (merged.type !== null) {
    query.set("type", merged.type);
  }

  if (overrides.statusAll === true) {
    query.set("status", "ALL");
  } else if (merged.status !== null) {
    query.set("status", merged.status);
  } else if (params.includeArchived && overrides.status === undefined) {
    query.set("status", "ALL");
  }

  if (merged.sort !== "name") {
    query.set("sort", merged.sort);
  }

  const defaultDirection = merged.sort === "createdAt" ? "desc" : "asc";

  if (merged.direction !== defaultDirection) {
    query.set("dir", merged.direction);
  }

  const changedFilters =
    overrides.page === undefined &&
    (overrides.search !== undefined ||
      overrides.type !== undefined ||
      overrides.status !== undefined ||
      overrides.statusAll !== undefined ||
      overrides.sort !== undefined ||
      overrides.direction !== undefined);

  const page = changedFilters ? 1 : merged.page;

  if (page > 1) {
    query.set("page", String(page));
  }

  if (merged.pageSize !== DEFAULT_PAGE_SIZE) {
    query.set("size", String(merged.pageSize));
  }

  const queryString = query.toString();

  return queryString === "" ? "/customers" : `/customers?${queryString}`;
}

/** The direction a sortable column header should switch to when clicked. */
export function nextDirection(
  params: CustomerListParams,
  field: CustomerSortField,
): SortDirection {
  if (params.sort !== field) {
    return field === "createdAt" ? "desc" : "asc";
  }

  return params.direction === "asc" ? "desc" : "asc";
}

export type PageInfo = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
  hasPrevious: boolean;
  hasNext: boolean;
};

/** Human-facing paging numbers, clamped so an out-of-range page reads sanely. */
export function pageInfo(
  params: CustomerListParams,
  total: number,
): PageInfo {
  const totalPages = Math.max(1, Math.ceil(total / params.pageSize));
  const page = Math.min(params.page, totalPages);
  const from = total === 0 ? 0 : (page - 1) * params.pageSize + 1;
  const to = Math.min(page * params.pageSize, total);

  return {
    page,
    pageSize: params.pageSize,
    total,
    totalPages,
    from,
    to,
    hasPrevious: page > 1,
    hasNext: page < totalPages,
  };
}
