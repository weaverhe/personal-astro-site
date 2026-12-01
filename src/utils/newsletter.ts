import type {D1Database} from "@cloudflare/workers-types";

export const createPendingContact = async (
  db: D1Database,
  name: string,
  email: string,
) => {
  const now = new Date().toISOString();
  const confirmationToken = crypto.randomUUID();
  const tokenExpirationMs = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
  const tokenExpirationDate = new Date(
    Date.now() + tokenExpirationMs,
  ).toISOString(); // 24 hours from now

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
      RETURNING confirmationToken
      `,
    )
    .bind(email, name, confirmationToken, tokenExpirationDate, now)
    .first<{confirmationToken: string}>();

  return row?.confirmationToken ?? null;
};

export const checkConfirmationToken = async (
  db: D1Database,
  email: string,
  token: string,
) => {
  const row = await db
    .prepare(
      `SELECT status, tokenExpiration
      FROM contacts
      WHERE email = ? AND confirmationToken = ?`,
    )
    .bind(email, token)
    .first<{status: string; tokenExpiration: string}>();

  return row ?? null;
};

export const updateContactByEmail = async (
  db: D1Database,
  email: string,
  updates: Record<string, unknown>,
) => {
  const clause = Object.keys(updates)
    .map((key) => `${key} = ?`)
    .join(", ");

  const values = Object.values(updates);

  const row = await db
    .prepare(
      `UPDATE contacts
      SET ${clause}
      WHERE email = ?
      RETURNING *`,
    )
    .bind(...values, email)
    .first();

  return row ?? null;
};

export const fetchContactByEmail = async (db: D1Database, email: string) => {
  const row = await db
    .prepare(
      `SELECT *
      FROM contacts
      WHERE email = ?`,
    )
    .bind(email)
    .first<{name: string}>();

  return row ?? null;
};
