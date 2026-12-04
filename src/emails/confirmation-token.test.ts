import {
  getConfirmationCooldownCutoff,
  getConfirmationTokenExpiration,
  isInConfirmationCooldown,
} from "./confirmation-token.ts";

const now = new Date("2026-01-15T12:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({toFake: ["Date"]});
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getConfirmationTokenExpiration", () => {
  test("expires tokens issued now in 24 hours", () => {
    expect(getConfirmationTokenExpiration()).toBe("2026-01-16T12:00:00.000Z");
  });
});

describe("getConfirmationCooldownCutoff", () => {
  test("is the expiration of a token issued 5 minutes ago", () => {
    expect(getConfirmationCooldownCutoff()).toBe("2026-01-16T11:55:00.000Z");
  });
});

describe("isInConfirmationCooldown", () => {
  test("is false when the contact has no token", () => {
    expect(isInConfirmationCooldown(null)).toBe(false);
  });

  test("is true for a token issued 2 minutes ago", () => {
    expect(isInConfirmationCooldown("2026-01-16T11:58:00.000Z")).toBe(true);
  });

  test("is false for a token issued exactly 5 minutes ago", () => {
    expect(isInConfirmationCooldown("2026-01-16T11:55:00.000Z")).toBe(false);
  });

  test("is false for a token issued 10 minutes ago", () => {
    expect(isInConfirmationCooldown("2026-01-16T11:50:00.000Z")).toBe(false);
  });

  test("is false for an expired token", () => {
    expect(isInConfirmationCooldown("2026-01-14T12:00:00.000Z")).toBe(false);
  });
});
