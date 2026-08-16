import type { ProductType } from "@/generated/prisma/enums";

/**
 * Parsing of the product list's URL parameters.
 *
 * Same shape and the same hostility assumptions as the customer list: an
 * unknown sort column must never reach the database, and the page size is
 * clamped so a hand-edited URL cannot ask for the whole catalogue.
 */

export const PRODUCT_SORT_FIELDS = [
  "name",
  "sku",
  "type",
  "price",
  "createdAt",
] as const;

export type ProductSortField = (typeof PRODUCT_SORT_FIELDS)[number];

export const SORT_DIRECTIONS = ["asc", "desc"] as const;

export type SortDirection = (typeof SORT_DIRECTIONS)[number];

const PRODUCT_TYPES: readonly ProductType[] = [
  "PHYSICAL_PRODUCT",
  "PRINTING_SERVICE",
  "CUSTOM_PRODUCT",
  "SERVICE",
];

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const MAX_SEARCH_LENGTH = 100;

export type ProductListParams = {
  search: string;
  productType: ProductType | null;
  categoryId: string | null;
  /** `null` shows active products only — the default working view. */
  active: boolean | null;
  sort: ProductSortField;
  direction: SortDirection;
  page: number;
  pageSize: number;
};

export type RawParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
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

export function parseProductListParams(raw: RawParams): ProductListParams {
  const search = (single(raw["q"]) ?? "").trim().slice(0, MAX_SEARCH_LENGTH);

  const typeParam = single(raw["type"]);
  const productType =
    typeParam !== undefined && PRODUCT_TYPES.includes(typeParam as ProductType)
      ? (typeParam as ProductType)
      : null;

  const categoryParam = single(raw["category"]);
  const categoryId =
    categoryParam !== undefined && categoryParam !== ""
      ? categoryParam
      : null;

  const activeParam = single(raw["active"]);
  const active =
    activeParam === "all" ? null : activeParam === "false" ? false : true;

  const sortParam = single(raw["sort"]);
  const sort =
    sortParam !== undefined &&
    PRODUCT_SORT_FIELDS.includes(sortParam as ProductSortField)
      ? (sortParam as ProductSortField)
      : "name";

  const directionParam = single(raw["dir"]);
  const direction =
    directionParam !== undefined &&
    SORT_DIRECTIONS.includes(directionParam as SortDirection)
      ? (directionParam as SortDirection)
      : sort === "createdAt"
        ? "desc"
        : "asc";

  return {
    search,
    productType,
    categoryId,
    active,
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

export function buildProductListHref(
  params: ProductListParams,
  overrides: Partial<ProductListParams> = {},
): string {
  const merged = { ...params, ...overrides };
  const query = new URLSearchParams();

  if (merged.search !== "") {
    query.set("q", merged.search);
  }

  if (merged.productType !== null) {
    query.set("type", merged.productType);
  }

  if (merged.categoryId !== null) {
    query.set("category", merged.categoryId);
  }

  if (merged.active === null) {
    query.set("active", "all");
  } else if (!merged.active) {
    query.set("active", "false");
  }

  if (merged.sort !== "name") {
    query.set("sort", merged.sort);
  }

  const defaultDirection = merged.sort === "createdAt" ? "desc" : "asc";

  if (merged.direction !== defaultDirection) {
    query.set("dir", merged.direction);
  }

  // Any change other than paging resets to page 1 — page 7 of a new filter is
  // usually empty.
  const changedFilters =
    overrides.page === undefined && Object.keys(overrides).length > 0;
  const page = changedFilters ? 1 : merged.page;

  if (page > 1) {
    query.set("page", String(page));
  }

  if (merged.pageSize !== DEFAULT_PAGE_SIZE) {
    query.set("size", String(merged.pageSize));
  }

  const queryString = query.toString();

  return queryString === "" ? "/products" : `/products?${queryString}`;
}

export function nextDirection(
  params: ProductListParams,
  field: ProductSortField,
): SortDirection {
  if (params.sort !== field) {
    return field === "createdAt" ? "desc" : "asc";
  }

  return params.direction === "asc" ? "desc" : "asc";
}

export type PageInfo = {
  page: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
  hasPrevious: boolean;
  hasNext: boolean;
};

export function pageInfo(
  params: ProductListParams,
  total: number,
): PageInfo {
  const totalPages = Math.max(1, Math.ceil(total / params.pageSize));
  const page = Math.min(params.page, totalPages);

  return {
    page,
    total,
    totalPages,
    from: total === 0 ? 0 : (page - 1) * params.pageSize + 1,
    to: Math.min(page * params.pageSize, total),
    hasPrevious: page > 1,
    hasNext: page < totalPages,
  };
}
