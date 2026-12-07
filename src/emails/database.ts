import type {D1Database} from "@cloudflare/workers-types";
import {
  getConfirmationCooldownCutoff,
  getConfirmationTokenExpiration,
} from "./confirmation-token.ts";

// eslint-disable-next-line @typescript-eslint/no-restricted-types -- D1 reads and writes SQL NULL as null
type Nullable<T> = T | null;

export type Contact = {
  name: string;
  email: string;
  status: "pending" | "subscribed" | "unsubscribed";
  confirmationToken: Nullable<string>;
  tokenExpiration: Nullable<string>;
  unsubscribeToken: Nullable<string>;
  createdAt: string;
  confirmedAt: Nullable<string>;
  unsubscribedAt: Nullable<string>;
};

export const createPendingContact = async (
  db: D1Database,
  name: string,
  email: string,
) => {
  const now = new Date().toISOString();
  const confirmationToken = crypto.randomUUID();
  const tokenExpirationDate = getConfirmationTokenExpiration();

  // Existing contacts only get a new token if they aren't subscribed and the
  // last one was issued before the cooldown window. Otherwise no row is returned.
  const row = await db
    .prepare(
      `INSERT INTO contacts (email, name, status, confirmationToken, tokenExpiration, createdAt)
      VALUES (?, ?, 'pending', ?, ?, ?)
      ON CONFLICT(email)
      DO UPDATE SET
        name = excluded.name,
        status = 'pending',
        confirmationToken = excluded.confirmationToken,
        tokenExpiration = excluded.tokenExpiration,
        confirmedAt = NULL,
        unsubscribedAt = NULL
      WHERE status != 'subscribed'
        AND (tokenExpiration IS NULL OR tokenExpiration <= ?)
      RETURNING confirmationToken
      `,
    )
    .bind(
      email,
      name,
      confirmationToken,
      tokenExpirationDate,
      now,
      getConfirmationCooldownCutoff(),
    )
    .first<{confirmationToken: string}>();

  return row?.confirmationToken ?? null;
};

export const checkConfirmationToken = async (db: D1Database, token: string) => {
  const row = await db
    .prepare(
      `SELECT status, tokenExpiration
      FROM contacts
      WHERE confirmationToken = ?`,
    )
    .bind(token)
    .first<{status: string; tokenExpiration: string}>();

  return row ?? null;
};

export const checkUnsubscribeToken = async (db: D1Database, token: string) => {
  const row = await db
    .prepare(
      `SELECT status, unsubscribeToken
      FROM contacts
      WHERE unsubscribeToken = ?`,
    )
    .bind(token)
    .first<{status: string; unsubscribeToken: string}>();

  return row ?? null;
};

const buildWhereClause = (where: Record<string, unknown>, caller: string) => {
  const whereKeys = Object.keys(where);

  if (whereKeys.length === 0) {
    throw new Error(`${caller} requires at least one where condition`);
  }

  return whereKeys.map((key) => `${key} = ?`).join(" AND ");
};

export const updateContact = async (
  db: D1Database,
  where: Partial<Contact>,
  updates: Partial<Contact>,
) => {
  const whereClause = buildWhereClause(where, "updateContact");

  const updateClause = Object.keys(updates)
    .map((key) => `${key} = ?`)
    .join(", ");

  const row = await db
    .prepare(
      `UPDATE contacts
      SET ${updateClause}
      WHERE ${whereClause}
      RETURNING *`,
    )
    .bind(...Object.values(updates), ...Object.values(where))
    .first<Contact>();

  return row ?? null;
};

export const fetchContact = async (db: D1Database, where: Partial<Contact>) => {
  const whereClause = buildWhereClause(where, "fetchContact");

  const row = await db
    .prepare(
      `SELECT *
      FROM contacts
      WHERE ${whereClause}`,
    )
    .bind(...Object.values(where))
    .first<Contact>();

  return row ?? null;
};

export const unsubscribeContact = async (db: D1Database, email: string) => {
  const row = await updateContact(
    db,
    {email},
    {
      status: "unsubscribed",
      unsubscribeToken: null,
      unsubscribedAt: new Date().toISOString(),
    },
  );

  return row;
};
