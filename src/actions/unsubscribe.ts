import {env} from "cloudflare:workers";
import {defineAction, ActionError} from "astro:actions";
import {z} from "astro/zod";
import {fetchContact, unsubscribeContact} from "../emails/database.ts";
import {isTurnstileTokenValid} from "./verify-turnstile.ts";

export const unsubscribe = defineAction({
  accept: "form",
  input: z.object({
    email: z.email({error: "Please enter a valid email."}),
    token: z.string({
      error: "Invalid token.",
    }),
    "cf-turnstile-response": z.string({
      error: "Please complete the verification",
    }),
  }),
  async handler(
    {email, token, "cf-turnstile-response": turnstileToken},
    context,
  ) {
    const isVerified = await isTurnstileTokenValid(
      turnstileToken,
      context.request.headers.get("CF-Connecting-IP") ?? undefined,
      context.url.hostname,
    );

    if (!isVerified) {
      throw new ActionError({
        code: "FORBIDDEN",
        message: "Verification failed, please try again.",
      });
    }

    const contact = await fetchContact(env.NEWSLETTER_DB, {email});
    if (contact?.unsubscribeToken !== token) {
      throw new ActionError({
        code: "NOT_FOUND",
        message: "Contact not found or invalid token.",
      });
    }

    await unsubscribeContact(env.NEWSLETTER_DB, email);

    return {
      success: true,
    };
  },
});
