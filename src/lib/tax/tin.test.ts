import { describe, expect, it } from "vitest";

import { formatTin, fullTin, parseTin, TinError } from "./tin";

describe("parseTin", () => {
  it("accepts the full form with a branch code", () => {
    expect(parseTin("669-891-847-00000")).toEqual({
      tin: "669-891-847",
      branchCode: "00000",
    });
  });

  it("accepts bare digits and defaults the branch to the head office", () => {
    expect(parseTin("669891847")).toEqual({
      tin: "669-891-847",
      branchCode: "00000",
    });
  });

  it("accepts a grouped TIN without a branch code", () => {
    expect(parseTin("669-891-847")).toEqual({
      tin: "669-891-847",
      branchCode: "00000",
    });
  });

  it("accepts a three-digit branch code and pads it", () => {
    expect(parseTin("669-891-847-001")).toEqual({
      tin: "669-891-847",
      branchCode: "00001",
    });
  });

  it("keeps a non-zero branch code", () => {
    expect(parseTin("669891847-00002").branchCode).toBe("00002");
  });

  it("tolerates spaces", () => {
    expect(parseTin(" 669 891 847 ").tin).toBe("669-891-847");
  });

  it("rejects the wrong number of digits", () => {
    expect(() => parseTin("12345")).toThrow(TinError);
    expect(() => parseTin("6698918")).toThrow(TinError);
    expect(() => parseTin("6698918470")).toThrow(TinError);
  });

  it("rejects non-digits", () => {
    expect(() => parseTin("669-891-84X")).toThrow(TinError);
    expect(() => parseTin("")).toThrow(TinError);
  });
});

describe("formatTin", () => {
  it("groups nine digits", () => {
    expect(formatTin("669891847")).toBe("669-891-847");
  });

  it("rejects anything but nine digits", () => {
    expect(() => formatTin("66989184")).toThrow(TinError);
    expect(() => formatTin("6698918470")).toThrow(TinError);
  });
});

describe("fullTin", () => {
  it("renders the form that appears on a BIR document", () => {
    expect(fullTin(parseTin("669891847"))).toBe("669-891-847-00000");
  });
});
