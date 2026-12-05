import { describe, it, expect } from "vitest";
import { parseTrustProxy } from "../src/app";

describe("parseTrustProxy", () => {
  it("true => 1", () => expect(parseTrustProxy("true")).toBe(1));
  it("false => false", () => expect(parseTrustProxy("false")).toBe(false));
  it("undefined => false", () => expect(parseTrustProxy(undefined)).toBe(false));
  it("positive int => number", () => expect(parseTrustProxy("2")).toBe(2));
  it("garbage => false", () => expect(parseTrustProxy("abc")).toBe(false));
  it("zero => false", () => expect(parseTrustProxy("0")).toBe(false));
});
