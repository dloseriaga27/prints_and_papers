import { describe, expect, it } from "vitest";

import {
  buildProductListHref,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  nextDirection,
  pageInfo,
  parseProductListParams,
} from "./list-params";

describe("parseProductListParams", () => {
  it("shows active products by default", () => {
    expect(parseProductListParams({})).toEqual({
      search: "",
      productType: null,
      categoryId: null,
      active: true,
      sort: "name",
      direction: "asc",
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  it("understands the three status choices", () => {
    expect(parseProductListParams({ active: "all" }).active).toBeNull();
    expect(parseProductListParams({ active: "false" }).active).toBe(false);
    expect(parseProductListParams({ active: "true" }).active).toBe(true);
  });

  it("ignores an unknown sort column rather than passing it to the database", () => {
    expect(parseProductListParams({ sort: "cost); DROP" }).sort).toBe("name");
  });

  it("ignores an unknown product type", () => {
    expect(parseProductListParams({ type: "WIDGET" }).productType).toBeNull();
    expect(parseProductListParams({ type: "SERVICE" }).productType).toBe(
      "SERVICE",
    );
  });

  it("clamps the page size", () => {
    expect(parseProductListParams({ size: "99999" }).pageSize).toBe(
      MAX_PAGE_SIZE,
    );
    expect(parseProductListParams({ size: "0" }).pageSize).toBe(
      DEFAULT_PAGE_SIZE,
    );
  });

  it("defaults a date sort to newest first", () => {
    expect(parseProductListParams({ sort: "createdAt" }).direction).toBe("desc");
  });
});

describe("buildProductListHref", () => {
  const base = parseProductListParams({});

  it("omits defaults", () => {
    expect(buildProductListHref(base)).toBe("/products");
  });

  it("carries filters and resets the page when they change", () => {
    const params = parseProductListParams({ q: "tarp", page: "4" });

    expect(buildProductListHref(params, { productType: "SERVICE" })).toBe(
      "/products?q=tarp&type=SERVICE",
    );
  });

  it("keeps the page when only paging", () => {
    const params = parseProductListParams({ q: "tarp", page: "2" });

    expect(buildProductListHref(params, { page: 3 })).toBe(
      "/products?q=tarp&page=3",
    );
  });

  it("round-trips through the parser", () => {
    const params = parseProductListParams({
      q: "tarp",
      type: "PRINTING_SERVICE",
      active: "all",
      sort: "sku",
      dir: "desc",
      page: "2",
    });

    const href = buildProductListHref(params);
    const query = Object.fromEntries(
      new URLSearchParams(href.split("?")[1] ?? ""),
    );

    expect(parseProductListParams(query)).toEqual(params);
  });
});

describe("nextDirection", () => {
  it("flips the active column and starts fresh on others", () => {
    const params = parseProductListParams({ sort: "name", dir: "asc" });

    expect(nextDirection(params, "name")).toBe("desc");
    expect(nextDirection(params, "sku")).toBe("asc");
    expect(nextDirection(params, "createdAt")).toBe("desc");
  });
});

describe("pageInfo", () => {
  it("clamps a page past the end", () => {
    const info = pageInfo(parseProductListParams({ page: "9" }), 25);

    expect(info.page).toBe(2);
    expect(info.to).toBe(25);
    expect(info.hasNext).toBe(false);
  });

  it("handles an empty catalogue", () => {
    expect(pageInfo(parseProductListParams({}), 0)).toMatchObject({
      from: 0,
      to: 0,
      totalPages: 1,
    });
  });
});
