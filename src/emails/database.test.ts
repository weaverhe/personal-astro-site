import type {D1Database} from "@cloudflare/workers-types";
import {
  type Contact,
  checkConfirmationToken,
  checkUnsubscribeToken,
  createPendingContact,
  fetchContact,
  unsubscribeContact,
  updateContact,
} from "./database.ts";

// eslint-disable-next-line @typescript-eslint/no-restricted-types -- D1's first() resolves null when no row is returned
type ReturnedRow<Row> = Row | null;

const token = "11111111-2222-3333-4444-555555555555";

const createFakeDb = <Row>(row: ReturnedRow<Row>) => {
  const first = vi.fn<() => Promise<ReturnedRow<Row>>>(async () => row);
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
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(new Date("2026-01-15T12:00:00.000Z"));
    vi.spyOn(crypto, "randomUUID").mockReturnValue(token);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("stores a pending contact with a new confirmation token", async () => {
    const {db, prepare, bind, first} = createFakeDb({confirmationToken: token});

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

  test("gives the new token a 24 hour expiration", async () => {
    const {db, bind} = createFakeDb({confirmationToken: token});

    await createPendingContact(db, "Reader", "reader@example.com");

    expect(bind.mock.calls[0]?.[3]).toBe("2026-01-16T12:00:00.000Z");
  });

  test("only reissues a token once the cooldown since the last one has passed", async () => {
    const {db, prepare, bind} = createFakeDb({confirmationToken: token});

    await createPendingContact(db, "Reader", "reader@example.com");

    expect(prepare.mock.calls[0]?.[0]).toContain(
      "AND (tokenExpiration IS NULL OR tokenExpiration <= ?)",
    );
    // The cutoff is the expiration a token issued 5 minutes ago would have.
    expect(bind.mock.calls[0]?.at(-1)).toBe("2026-01-16T11:55:00.000Z");
  });

  test("returns the token the database stored", async () => {
    const {db, first} = createFakeDb({confirmationToken: token});
    first.mockResolvedValue({confirmationToken: "stored-token"});

    const result = await createPendingContact(
      db,
      "Reader",
      "reader@example.com",
    );

    expect(result).toBe("stored-token");
  });

  test("returns null when the contact is already subscribed", async () => {
    const {db, first} = createFakeDb({confirmationToken: token});
    first.mockResolvedValue(null);

    const result = await createPendingContact(
      db,
      "Reader",
      "reader@example.com",
    );

    expect(result).toBeNull();
  });

  test("throws when the database query fails", async () => {
    const {db, first} = createFakeDb({confirmationToken: token});
    first.mockRejectedValue(new Error("D1 unavailable"));

    await expect(
      createPendingContact(db, "Reader", "reader@example.com"),
    ).rejects.toThrow("D1 unavailable");
  });
});

describe("checkConfirmationToken", () => {
  const pendingContact = {
    status: "pending",
    tokenExpiration: "2026-11-26T12:00:00.000Z",
  };

  test("looks up the contact by token", async () => {
    const {db, bind} = createFakeDb(pendingContact);

    await checkConfirmationToken(db, token);

    expect(bind).toHaveBeenCalledOnce();
    expect(bind).toHaveBeenCalledWith(token);
  });

  test("returns the contact's status and token expiration", async () => {
    const {db} = createFakeDb(pendingContact);

    const result = await checkConfirmationToken(db, token);

    expect(result).toEqual(pendingContact);
  });

  test("returns null when no contact matches the email and token", async () => {
    const {db} = createFakeDb(null);

    const result = await checkConfirmationToken(db, token);

    expect(result).toBeNull();
  });
});

describe("checkUnsubscribeToken", () => {
  const subscribedContact = {
    status: "subscribed",
    unsubscribeToken: token,
  };

  test("looks up the contact by unsubscribe token", async () => {
    const {db, prepare, bind} = createFakeDb(subscribedContact);

    await checkUnsubscribeToken(db, token);

    expect(prepare.mock.calls[0]?.[0]).toContain("WHERE unsubscribeToken = ?");
    expect(bind).toHaveBeenCalledOnce();
    expect(bind).toHaveBeenCalledWith(token);
  });

  test("returns the contact's status and unsubscribe token", async () => {
    const {db} = createFakeDb(subscribedContact);

    const result = await checkUnsubscribeToken(db, token);

    expect(result).toEqual(subscribedContact);
  });

  test("returns null when no contact has the token", async () => {
    const {db} = createFakeDb(null);

    const result = await checkUnsubscribeToken(db, token);

    expect(result).toBeNull();
  });
});

describe("updateContact", () => {
  const where = {email: "reader@example.com"};
  const updates: Partial<Contact> = {
    status: "subscribed",
    confirmedAt: "2026-11-25T12:00:00.000Z",
  };

  test("sets each update and binds its value in the same order", async () => {
    const {db, prepare, bind} = createFakeDb({email: "reader@example.com"});

    await updateContact(db, where, updates);

    expect(prepare.mock.calls[0]?.[0]).toContain(
      "SET status = ?, confirmedAt = ?",
    );
    expect(prepare.mock.calls[0]?.[0]).toContain("WHERE email = ?");
    expect(bind).toHaveBeenCalledWith(
      "subscribed",
      "2026-11-25T12:00:00.000Z",
      "reader@example.com",
    );
  });

  test("joins multiple where conditions with AND and binds them after the updates", async () => {
    const {db, prepare, bind} = createFakeDb({email: "reader@example.com"});

    await updateContact(
      db,
      {email: "reader@example.com", confirmationToken: token},
      updates,
    );

    expect(prepare.mock.calls[0]?.[0]).toContain(
      "WHERE email = ? AND confirmationToken = ?",
    );
    expect(bind).toHaveBeenCalledWith(
      "subscribed",
      "2026-11-25T12:00:00.000Z",
      "reader@example.com",
      token,
    );
  });

  test("binds null updates as-is so D1 writes NULL instead of an empty string", async () => {
    const {db, prepare, bind} = createFakeDb({email: "reader@example.com"});

    await updateContact(db, where, {
      confirmationToken: null,
      tokenExpiration: null,
    });

    expect(prepare.mock.calls[0]?.[0]).toContain(
      "SET confirmationToken = ?, tokenExpiration = ?",
    );
    expect(bind).toHaveBeenCalledWith(null, null, "reader@example.com");
  });

  test("throws without querying when no where conditions are given", async () => {
    const {db, prepare} = createFakeDb(null);

    await expect(updateContact(db, {}, updates)).rejects.toThrow(
      "updateContact requires at least one where condition",
    );
    expect(prepare).not.toHaveBeenCalled();
  });

  test("returns the updated contact", async () => {
    const updatedContact = {email: "reader@example.com", ...updates};
    const {db} = createFakeDb(updatedContact);

    const result = await updateContact(db, where, updates);

    expect(result).toEqual(updatedContact);
  });

  test("returns null when no contact matches the where conditions", async () => {
    const {db} = createFakeDb(null);

    const result = await updateContact(db, where, updates);

    expect(result).toBeNull();
  });
});

describe("fetchContact", () => {
  const where = {email: "reader@example.com"};
  const contact = {
    email: "reader@example.com",
    name: "Reader",
    status: "subscribed",
  };

  test("looks up the contact by the where conditions", async () => {
    const {db, prepare, bind} = createFakeDb(contact);

    await fetchContact(db, where);

    expect(prepare.mock.calls[0]?.[0]).toContain("WHERE email = ?");
    expect(bind).toHaveBeenCalledOnce();
    expect(bind).toHaveBeenCalledWith("reader@example.com");
  });

  test("joins multiple where conditions with AND and binds them in the same order", async () => {
    const {db, prepare, bind} = createFakeDb(contact);

    await fetchContact(db, {
      email: "reader@example.com",
      status: "subscribed",
    });

    expect(prepare.mock.calls[0]?.[0]).toContain(
      "WHERE email = ? AND status = ?",
    );
    expect(bind).toHaveBeenCalledWith("reader@example.com", "subscribed");
  });

  test("throws without querying when no where conditions are given", async () => {
    const {db, prepare} = createFakeDb(contact);

    await expect(fetchContact(db, {})).rejects.toThrow(
      "fetchContact requires at least one where condition",
    );
    expect(prepare).not.toHaveBeenCalled();
  });

  test("returns the contact", async () => {
    const {db} = createFakeDb(contact);

    const result = await fetchContact(db, where);

    expect(result).toEqual(contact);
  });

  test("returns null when no contact matches the where conditions", async () => {
    const {db} = createFakeDb(null);

    const result = await fetchContact(db, where);

    expect(result).toBeNull();
  });

  test("throws when the database query fails", async () => {
    const {db, first} = createFakeDb(contact);
    first.mockRejectedValue(new Error("D1 unavailable"));

    await expect(fetchContact(db, where)).rejects.toThrow("D1 unavailable");
  });
});

describe("unsubscribeContact", () => {
  beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(new Date("2026-01-15T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("only updates the contact with the given email", async () => {
    const {db, prepare, bind} = createFakeDb({email: "reader@example.com"});

    await unsubscribeContact(db, "reader@example.com");

    expect(prepare.mock.calls[0]?.[0]).toContain("WHERE email = ?");
    expect(bind.mock.calls[0]?.at(-1)).toBe("reader@example.com");
  });

  test("marks the contact as unsubscribed and records when it happened", async () => {
    const {db, prepare, bind} = createFakeDb({email: "reader@example.com"});

    await unsubscribeContact(db, "reader@example.com");

    expect(prepare.mock.calls[0]?.[0]).toContain(
      "SET status = ?, unsubscribeToken = ?, unsubscribedAt = ?",
    );
    expect(bind.mock.calls[0]?.[0]).toBe("unsubscribed");
    expect(bind.mock.calls[0]?.[2]).toBe("2026-01-15T12:00:00.000Z");
  });

  test("clears the unsubscribe token with null so the emailed link stops working and the UNIQUE column accepts it", async () => {
    const {db, bind} = createFakeDb({email: "reader@example.com"});

    await unsubscribeContact(db, "reader@example.com");

    expect(bind.mock.calls[0]?.[1]).toBeNull();
  });

  test("returns the updated contact", async () => {
    const updatedContact = {
      email: "reader@example.com",
      status: "unsubscribed",
    };
    const {db} = createFakeDb(updatedContact);

    const result = await unsubscribeContact(db, "reader@example.com");

    expect(result).toEqual(updatedContact);
  });

  test("returns null when no contact has the email", async () => {
    const {db} = createFakeDb(null);

    const result = await unsubscribeContact(db, "reader@example.com");

    expect(result).toBeNull();
  });

  test("throws when the database query fails", async () => {
    const {db, first} = createFakeDb({email: "reader@example.com"});
    first.mockRejectedValue(new Error("D1 unavailable"));

    await expect(unsubscribeContact(db, "reader@example.com")).rejects.toThrow(
      "D1 unavailable",
    );
  });
});
