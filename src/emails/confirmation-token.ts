import type {Contact} from "./database.ts";

/**
 * How long a confirmation link stays valid.
 */
export const CONFIRMATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Minimum time between confirmation emails to the same address.
 */
export const CONFIRMATION_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * The expiration timestamp for a confirmation token issued now.
 */
export const getConfirmationTokenExpiration = () =>
  new Date(Date.now() + CONFIRMATION_TOKEN_TTL_MS).toISOString();

/**
 * Tokens expiring after this timestamp were issued within the cooldown window.
 * A token's issue time is its expiration minus the TTL, so no extra column is needed.
 */
export const getConfirmationCooldownCutoff = () =>
  new Date(
    Date.now() + CONFIRMATION_TOKEN_TTL_MS - CONFIRMATION_COOLDOWN_MS,
  ).toISOString();

/**
 * Whether a token with this expiration was issued too recently to send another.
 */
export const isInConfirmationCooldown = (
  tokenExpiration: Contact["tokenExpiration"],
) =>
  tokenExpiration !== null && tokenExpiration > getConfirmationCooldownCutoff();
