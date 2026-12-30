import { describe, expect, it } from "vitest";
import { wrap } from "../../src/scene/canvas";
import { fakeContext } from "./site";

const ctx = fakeContext(); // every character is 10 wide

describe("wrapping text", () => {
  it("breaks between words", () => {
    expect(wrap(ctx, "one two three", 70)).toEqual(["one two", "three"]);
  });

  it("cuts a word that is wider than a line", () => {
    expect(wrap(ctx, "a abcdefgh", 30)).toEqual(["a", "abc", "def", "gh"]);
  });

  it("gives no lines for no text", () => {
    expect(wrap(ctx, "", 30)).toEqual([]);
  });
});
