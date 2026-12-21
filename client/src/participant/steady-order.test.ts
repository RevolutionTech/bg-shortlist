import { describe, expect, it } from "vitest";
import { keepOrder } from "./steady-order";

describe("keepOrder", () => {
  it("keeps the held order when the sorted order is different", () => {
    expect(keepOrder([1, 2, 3], [3, 2, 1])).toEqual([1, 2, 3]);
  });

  it("puts a new game at the end", () => {
    expect(keepOrder([1, 2], [4, 2, 1])).toEqual([1, 2, 4]);
  });

  it("drops a game that is gone", () => {
    expect(keepOrder([1, 2, 3], [3, 1])).toEqual([1, 3]);
  });
});
