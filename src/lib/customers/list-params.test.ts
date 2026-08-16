import { describe, expect, it } from "vitest";

import {
  buildListHref,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MAX_SEARCH_LENGTH,
  nextDirection,
  pageInfo,
  parseCustomerListParams,
} from "./list-params";

describe("parseCustomerListParams — defaults", () => {
  it("returns a sane view for an empty query string", () => {
    expect(parseCustomerListParams({})).toEqual({
      search: "",
      type: null,
      status: null,
      includeArchived: false,
      sort: "name",
      direction: "asc",
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  it("defaults a date sort to newest first", () => {
    const params = parseCustomerListParams({ sort: "createdAt" });

    expect(params.direction).toBe("desc");
  });
});

describe("parseCustomerListParams — hostile input", () => {
  it("ignores an unknown sort column rather than passing it to the database", () => {
    expect(parseCustomerListParams({ sort: "passwordHash" }).sort).toBe("name");
    expect(parseCustomerListParams({ dir: "sideways" }).direction).toBe("asc");
  });

  it("ignores unknown enum values", () => {
    expect(parseCustomerListParams({ type: "ROBOT" }).type).toBeNull();
    expect(parseCustomerListParams({ status: "DELETED" }).status).toBeNull();
  });

  it("clamps the page size so a URL cannot request the whole table", () => {
    expect(parseCustomerListParams({ size: "100000" }).pageSize).toBe(
      MAX_PAGE_SIZE,
    );
    expect(parseCustomerListParams({ size: "0" }).pageSize).toBe(
      DEFAULT_PAGE_SIZE,
    );
    expect(parseCustomerListParams({ size: "-5" }).pageSize).toBe(
      DEFAULT_PAGE_SIZE,
    );
    expect(parseCustomerListParams({ size: "abc" }).pageSize).toBe(
      DEFAULT_PAGE_SIZE,
    );
  });

  it("rejects a non-positive page", () => {
    expect(parseCustomerListParams({ page: "0" }).page).toBe(1);
    expect(parseCustomerListParams({ page: "-3" }).page).toBe(1);
    expect(parseCustomerListParams({ page: "not-a-number" }).page).toBe(1);
  });

  it("truncates an over-long search instead of rejecting it", () => {
    const long = "x".repeat(500);

    expect(parseCustomerListParams({ q: long }).search).toHaveLength(
      MAX_SEARCH_LENGTH,
    );
  });

  it("takes the first value when a parameter is repeated", () => {
    expect(parseCustomerListParams({ type: ["BUSINESS", "INDIVIDUAL"] }).type).toBe(
      "BUSINESS",
    );
  });

  it("trims the search term", () => {
    expect(parseCustomerListParams({ q: "  cruz  " }).search).toBe("cruz");
  });
});

describe("parseCustomerListParams — archived", () => {
  it("hides archived customers by default", () => {
    const params = parseCustomerListParams({});

    expect(params.status).toBeNull();
    expect(params.includeArchived).toBe(false);
  });

  it("includes everything when asked", () => {
    expect(parseCustomerListParams({ status: "ALL" }).includeArchived).toBe(true);
  });

  it("treats an explicit archived filter as including archived", () => {
    const params = parseCustomerListParams({ status: "ARCHIVED" });

    expect(params.status).toBe("ARCHIVED");
    expect(params.includeArchived).toBe(true);
  });
});

describe("buildListHref", () => {
  const base = parseCustomerListParams({});

  it("omits defaults so the common URL stays clean", () => {
    expect(buildListHref(base)).toBe("/customers");
  });

  it("carries the current filters through", () => {
    const params = parseCustomerListParams({ q: "cruz", type: "BUSINESS" });

    expect(buildListHref(params)).toBe("/customers?q=cruz&type=BUSINESS");
  });

  it("resets to page 1 when a filter changes", () => {
    const params = parseCustomerListParams({ page: "7", q: "cruz" });

    // Staying on page 7 of a different result set would show nothing.
    expect(buildListHref(params, { sort: "code" })).toBe(
      "/customers?q=cruz&sort=code",
    );
  });

  it("keeps the page when only paging", () => {
    const params = parseCustomerListParams({ q: "cruz", page: "2" });

    expect(buildListHref(params, { page: 3 })).toBe("/customers?q=cruz&page=3");
  });

  it("omits a direction that is already the default for the column", () => {
    const params = parseCustomerListParams({});

    expect(buildListHref(params, { sort: "createdAt", direction: "desc" })).toBe(
      "/customers?sort=createdAt",
    );
    expect(buildListHref(params, { sort: "createdAt", direction: "asc" })).toBe(
      "/customers?sort=createdAt&dir=asc",
    );
  });

  it("round-trips through the parser", () => {
    const params = parseCustomerListParams({
      q: "cruz",
      type: "BUSINESS",
      sort: "code",
      dir: "desc",
      page: "3",
    });

    const href = buildListHref(params);
    const query = Object.fromEntries(
      new URLSearchParams(href.split("?")[1] ?? ""),
    );

    expect(parseCustomerListParams(query)).toEqual(params);
  });
});

describe("nextDirection", () => {
  it("starts ascending on a new text column", () => {
    const params = parseCustomerListParams({});

    expect(nextDirection(params, "code")).toBe("asc");
  });

  it("starts descending on a new date column", () => {
    const params = parseCustomerListParams({});

    expect(nextDirection(params, "createdAt")).toBe("desc");
  });

  it("flips the direction of the active column", () => {
    const ascending = parseCustomerListParams({ sort: "name", dir: "asc" });
    const descending = parseCustomerListParams({ sort: "name", dir: "desc" });

    expect(nextDirection(ascending, "name")).toBe("desc");
    expect(nextDirection(descending, "name")).toBe("asc");
  });
});

describe("pageInfo", () => {
  it("describes a full page", () => {
    const params = parseCustomerListParams({ page: "2" });

    expect(pageInfo(params, 45)).toEqual({
      page: 2,
      pageSize: 20,
      total: 45,
      totalPages: 3,
      from: 21,
      to: 40,
      hasPrevious: true,
      hasNext: true,
    });
  });

  it("handles an empty result set", () => {
    const info = pageInfo(parseCustomerListParams({}), 0);

    expect(info).toMatchObject({
      page: 1,
      totalPages: 1,
      from: 0,
      to: 0,
      hasPrevious: false,
      hasNext: false,
    });
  });

  it("clamps a page beyond the end rather than showing 'page 9 of 3'", () => {
    const info = pageInfo(parseCustomerListParams({ page: "9" }), 45);

    expect(info.page).toBe(3);
    expect(info.hasNext).toBe(false);
    expect(info.to).toBe(45);
  });

  it("counts the last partial page", () => {
    const info = pageInfo(parseCustomerListParams({ page: "3" }), 41);

    expect(info.from).toBe(41);
    expect(info.to).toBe(41);
  });
});
