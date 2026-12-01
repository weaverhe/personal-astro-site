import {env} from "cloudflare:workers";
import {defineAction, ActionError} from "astro:actions";
import {z} from "astro/zod";
import {
  fetchContactByEmail,
  updateContactByEmail,
} from "../utils/newsletter.ts";
import {fillTemplate} from "../emails/templates.ts";
import {sendEmail} from "../emails/resend.ts";
import {isTurnstileTokenValid} from "./verify-turnstile.ts";

export const requestNewToken = defineAction({
  accept: "form",
  input: z.object({
    email: z.email({error: "Please enter a valid email."}),
    "cf-turnstile-response": z.string({
      error: "Please complete the verification",
    }),
  }),
  async handler({email, "cf-turnstile-response": token}, context) {
    const isVerified = await isTurnstileTokenValid(
      token,
      context.request.headers.get("CF-Connecting-IP") ?? undefined,
    );

    if (!isVerified) {
      throw new ActionError({
        code: "FORBIDDEN",
        message: "Verification failed, please try again.",
      });
    }

    try {
      const confirmationToken = crypto.randomUUID();
      const dayInMilliseconds = 24 * 60 * 60 * 1000;
      const tokenExpirationDate = new Date(
        Date.now() + dayInMilliseconds,
      ).toISOString(); // 24 hours from now

      // Set the new token
      await updateContactByEmail(env.NEWSLETTER_DB, email, {
        confirmationToken,
        tokenExpiration: tokenExpirationDate,
      });

      // Fetch the user's full information
      const userInfo = await fetchContactByEmail(env.NEWSLETTER_DB, email);

      // Prepare & send the confirmation email
      const confirmUrl = new URL("/newsletter/confirm", context.url);
      confirmUrl.searchParams.set("email", email);
      confirmUrl.searchParams.set("token", confirmationToken);

      const emailUrl = new URL("/emails/confirm/", context.url);
      const emailContentFetchResponse = import.meta.env.DEV
        ? await fetch(emailUrl)
        : await env.ASSETS.fetch(emailUrl);

      if (!emailContentFetchResponse.ok) {
        throw new ActionError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch email template.",
        });
      }

      const baseEmailContent = await emailContentFetchResponse.text();
      const emailContent = fillTemplate("confirm", baseEmailContent, {
        name: userInfo?.name ?? "",
        confirmUrl: confirmUrl.href,
      });

      const sendEmailResult = await sendEmail({
        to: email,
        subject: "Confirm your subscription",
        html: emailContent,
      });

      if (sendEmailResult.status === "error") {
        throw new ActionError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to send confirmation email.",
        });
      }
    } catch (error) {
      console.error(error);
      throw new ActionError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to request a new confirmation token.",
      });
    }

    return {
      success: true,
    };
  },
});
