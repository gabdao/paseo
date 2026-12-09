import { describe, expect, it } from "vitest";
import { shortDate } from "./ticket-dates";

const now = new Date("2026-12-09T12:00:00Z");

describe("shortDate", () => {
  it("leaves the year out for this year and keeps it for another", () => {
    expect(shortDate("2026-10-16T10:00:00Z", "en-US", now)).toBe("Oct 16");
    expect(shortDate("2025-10-16T10:00:00Z", "en-US", now)).toBe("Oct 16, 2025");
  });

  it("answers nothing for a date it can't read", () => {
    expect(shortDate("not a date", "en-US", now)).toBe("");
  });
});
