import type {Contact} from "./database.ts";

/**
 * Builds a full contact row, shaped like the rows D1 returns from `SELECT *`.
 * Nullable columns default to null. Pass overrides for the fields a test cares about.
 */
export const createContact = (overrides: Partial<Contact> = {}): Contact => ({
  name: "Reader",
  email: "reader@example.com",
  status: "pending",
  confirmationToken: null,
  tokenExpiration: null,
  unsubscribeToken: null,
  createdAt: "2026-01-15T12:00:00.000Z",
  confirmedAt: null,
  unsubscribedAt: null,
  ...overrides,
});
