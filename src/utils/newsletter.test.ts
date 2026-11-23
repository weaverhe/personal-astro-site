import type {D1Database} from "@cloudflare/workers-types";
import {createPendingContact} from "./newsletter.ts";

// eslint-disable-next-line @typescript-eslint/no-restricted-types -- D1's first() resolves null when no row is returned
type ReturnedRow = {confirmationToken: string} | null;

const token = "11111111-2222-3333-4444-555555555555";

const createFakeDb = () => {
  const first = vi.fn<() => Promise<ReturnedRow>>(async () => ({
    confirmationToken: token,
  }));
  const bind = vi.fn((..._values: unknown[]) => ({first}));
  const prepare = vi.fn((_query: string) => ({bind}));

  return {
    db: {prepare} as unknown as D1Database,
    prepare,
    bind,
    first,
  };
};

describe("createPendingContact", () => {
  beforeEach(() => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(token);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("stores a pending contact with a new confirmation token", async () => {
    const {db, prepare, bind, first} = createFakeDb();

    await createPendingContact(db, "Reader", "reader@example.com");

    expect(bind).toHaveBeenCalledOnce();
    expect(bind.mock.calls[0]?.slice(0, 3)).toEqual([
      "reader@example.com",
      "Reader",
      token,
    ]);
    expect(first).toHaveBeenCalledOnce();
    expect(prepare.mock.calls[0]?.[0]).toContain("RETURNING confirmationToken");
  });

  test("returns the token the database stored", async () => {
    const {db, first} = createFakeDb();
    first.mockResolvedValue({confirmationToken: "stored-token"});

    const result = await createPendingContact(
      db,
      "Reader",
      "reader@example.com",
    );

    expect(result).toBe("stored-token");
  });

  test("returns null when the contact is already subscribed", async () => {
    const {db, first} = createFakeDb();
    first.mockResolvedValue(null);

    const result = await createPendingContact(
      db,
      "Reader",
      "reader@example.com",
    );

    expect(result).toBeNull();
  });

  test("throws when the database query fails", async () => {
    const {db, first} = createFakeDb();
    first.mockRejectedValue(new Error("D1 unavailable"));

    await expect(
      createPendingContact(db, "Reader", "reader@example.com"),
    ).rejects.toThrow("D1 unavailable");
  });
});
