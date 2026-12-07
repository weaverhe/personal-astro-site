import {env} from "cloudflare:workers";
import {sendEmail} from "./resend.ts";

/**
 * The tokens used in each email template.
 */
export const templateTokens = {
  confirm: ["confirmUrl"],
  welcome: ["name", "unsubscribeUrl"],
} as const;

export type TemplateName = keyof typeof templateTokens;

export type TokenName<T extends TemplateName = TemplateName> =
  (typeof templateTokens)[T][number];

/**
 * Returns the token string for a given key.
 */
export const token = (key: TokenName) => `%%${key}%%`;

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

/**
 * Fills the template with the provided token values.
 */
export const fillTemplate = <T extends TemplateName>(
  _template: T,
  html: string,
  values: Record<TokenName<T>, string>,
) => {
  html = html.replaceAll(/%%(?<key>\w+)%%/gv, (_match, key: string) => {
    if (!Object.hasOwn(values, key)) {
      throw new Error(`Missing value for token: ${key}`);
    }

    return escapeHtml(values[key as TokenName<T>]);
  });

  return html;
};

/**
 * Send an email using a template.
 */
export const sendTemplateEmail = async <T extends TemplateName>({
  template,
  tokenValues,
  to,
  subject,
  requestUrl,
}: {
  template: T;
  tokenValues: Record<TokenName<T>, string>;
  to: string;
  subject: string;
  requestUrl: string;
}) => {
  const emailUrl = new URL(`/emails/${template}/`, requestUrl);
  const emailContentFetchResponse = import.meta.env.DEV
    ? await fetch(emailUrl)
    : await env.ASSETS.fetch(emailUrl);

  if (!emailContentFetchResponse.ok) {
    throw new Error(
      `Failed to fetch email template: ${emailContentFetchResponse.statusText}`,
    );
  }

  const emailHtml = await emailContentFetchResponse.text();
  const filledHtml = fillTemplate(template, emailHtml, tokenValues);
  const optionalTokens: Partial<Record<TokenName, string>> = tokenValues;

  const {unsubscribeUrl} = optionalTokens;

  await sendEmail({
    to,
    subject,
    html: filledHtml,
    unsubscribeUrl,
  });
};
