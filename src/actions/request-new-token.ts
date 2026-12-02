import {env} from "cloudflare:workers";
import {defineAction, ActionError} from "astro:actions";
import {z} from "astro/zod";
import {fetchContactByEmail, updateContact} from "../emails/database.ts";
import {sendTemplateEmail} from "../emails/templates.ts";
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
      await updateContact(
        env.NEWSLETTER_DB,
        {email},
        {
          confirmationToken,
          tokenExpiration: tokenExpirationDate,
        },
      );

      // Fetch the user's full information
      const userInfo = await fetchContactByEmail(env.NEWSLETTER_DB, email);

      // Prepare & send the confirmation email
      const confirmUrl = new URL("/newsletter/confirm", context.url);
      confirmUrl.searchParams.set("email", email);
      confirmUrl.searchParams.set("token", confirmationToken);

      await sendTemplateEmail({
        template: "confirm",
        to: email,
        subject: "Confirm your subscription",
        tokenValues: {
          name: userInfo?.name ?? "",
          confirmUrl: confirmUrl.href,
        },
        requestUrl: context.url.href,
      });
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
