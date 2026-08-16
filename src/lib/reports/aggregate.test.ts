import { describe, expect, it } from "vitest";

import {
  estimateProfit,
  groupAmounts,
  summariseCollections,
  summariseExpenses,
  summariseSales,
} from "./aggregate";

/** Report arithmetic. These are the figures a business is judged on. */

describe("summariseSales", () => {
  const rows = [
    { subtotal: "1800.00", discountTotal: "180.00", taxTotal: "0.00", total: "1620.00" },
    { subtotal: "500.00", discountTotal: "0.00", taxTotal: "0.00", total: "500.00" },
  ];

  it("separates what the price list said from what was charged", () => {
    const summary = summariseSales(rows);

    expect(summary.count).toBe(2);
    expect(summary.gross.toFixed(2)).toBe("2300.00");
    expect(summary.discounts.toFixed(2)).toBe("180.00");
    expect(summary.net.toFixed(2)).toBe("2120.00");
  });

  it("reports zero tax under a non-VAT registration", () => {
    // The percentage tax is the seller's own and never appears on a line, so a
    // sales report for this shop shows no tax — that is the right figure.
    expect(summariseSales(rows).tax.toFixed(2)).toBe("0.00");
  });

  it("is all zeroes for an empty period", () => {
    const summary = summariseSales([]);

    expect(summary.count).toBe(0);
    expect(summary.gross.toFixed(2)).toBe("0.00");
    expect(summary.net.toFixed(2)).toBe("0.00");
  });

  it("does not lose centavos across many sales", () => {
    const many = Array.from({ length: 3 }, () => ({
      subtotal: "33.33",
      discountTotal: "0.00",
      taxTotal: "0.00",
      total: "33.33",
    }));

    expect(summariseSales(many).net.toFixed(2)).toBe("99.99");
  });
});

describe("groupAmounts", () => {
  it("groups and orders by size", () => {
    const grouped = groupAmounts(
      [
        { method: "CASH", amount: "100" },
        { method: "GCASH", amount: "500" },
        { method: "CASH", amount: "50" },
      ],
      (row) => row.method,
      (row) => row.amount,
    );

    expect(grouped[0]?.key).toBe("GCASH");
    expect(grouped[0]?.amount.toFixed(2)).toBe("500.00");
    expect(grouped[1]?.key).toBe("CASH");
    expect(grouped[1]?.amount.toFixed(2)).toBe("150.00");
    expect(grouped[1]?.count).toBe(2);
  });

  it("is empty for no rows", () => {
    expect(groupAmounts([], () => "x", () => 0)).toEqual([]);
  });
});

describe("summariseCollections", () => {
  it("nets refunds off what was received", () => {
    const summary = summariseCollections(
      [
        { method: "CASH", amount: "1000" },
        { method: "GCASH", amount: "800" },
      ],
      [{ method: "CASH", amount: "300" }],
    );

    expect(summary.received.toFixed(2)).toBe("1800.00");
    expect(summary.refunded.toFixed(2)).toBe("300.00");
    expect(summary.net.toFixed(2)).toBe("1500.00");
  });

  it("breaks receipts down by method", () => {
    const summary = summariseCollections(
      [
        { method: "CASH", amount: "1000" },
        { method: "CASH", amount: "500" },
        { method: "GCASH", amount: "800" },
      ],
      [],
    );

    expect(summary.byMethod).toHaveLength(2);
    expect(summary.byMethod[0]?.key).toBe("CASH");
    expect(summary.byMethod[0]?.amount.toFixed(2)).toBe("1500.00");
  });

  it("can go negative when refunds exceed a quiet period's receipts", () => {
    // Refunding January's sale in February leaves February negative, and that
    // is the truth rather than something to clamp away.
    const summary = summariseCollections([], [{ method: "CASH", amount: "500" }]);

    expect(summary.net.toFixed(2)).toBe("-500.00");
  });
});

describe("summariseExpenses", () => {
  const rows = [
    { category: "ELECTRICITY", method: "CASH", amount: "4250.75" },
    { category: "INK", method: "GCASH", amount: "1850.00" },
    { category: "INK", method: "CASH", amount: "900.00" },
  ];

  it("totals and groups both ways", () => {
    const summary = summariseExpenses(rows);

    expect(summary.count).toBe(3);
    expect(summary.total.toFixed(2)).toBe("7000.75");
    expect(summary.byCategory[0]?.key).toBe("ELECTRICITY");
    expect(summary.byCategory[1]?.key).toBe("INK");
    expect(summary.byCategory[1]?.amount.toFixed(2)).toBe("2750.00");
    expect(summary.byMethod[0]?.key).toBe("CASH");
    expect(summary.byMethod[0]?.amount.toFixed(2)).toBe("5150.75");
  });
});

describe("estimateProfit", () => {
  it("works down from net sales to an estimate", () => {
    const estimate = estimateProfit("10000", "4000", "3000");

    expect(estimate.grossProfit.toFixed(2)).toBe("6000.00");
    expect(estimate.estimatedProfit.toFixed(2)).toBe("3000.00");
    expect(estimate.marginPercent?.toFixed(2)).toBe("30.00");
  });

  it("reports a loss as a loss", () => {
    const estimate = estimateProfit("1000", "600", "900");

    expect(estimate.estimatedProfit.toFixed(2)).toBe("-500.00");
    expect(estimate.marginPercent?.toFixed(2)).toBe("-50.00");
  });

  it("has no margin to report when nothing was sold", () => {
    // Dividing by zero sales would be a percentage of nothing.
    expect(estimateProfit("0", "0", "500").marginPercent).toBeNull();
  });

  it("carries the flag that says cost of sales is understated", () => {
    // A line whose product had no cost recorded makes the whole figure a floor
    // rather than an estimate, and the screen has to say so.
    expect(estimateProfit("100", "0", "0", true).costIncomplete).toBe(true);
    expect(estimateProfit("100", "0", "0").costIncomplete).toBe(false);
  });
});
