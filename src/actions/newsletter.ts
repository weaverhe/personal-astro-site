import {env} from "cloudflare:workers";
import {ActionError, defineAction} from "astro:actions";
import {z} from "astro/zod";
import {createPendingContact} from "../emails/database.ts";
import {sendTemplateEmail} from "../emails/templates.ts";
import {getSiteOrigin} from "../emails/utils.ts";
import {isTurnstileTokenValid} from "./verify-turnstile.ts";

export const newsletter = defineAction({
  accept: "form",
  input: z.object({
    name: z
      .string({error: "Please enter your name."})
      .trim()
      .min(1, "Please enter your name."),
    email: z.email({error: "Please enter a valid email."}),
    "cf-turnstile-response": z.string({
      error: "Please complete the verification.",
    }),
  }),
  async handler({name, email, "cf-turnstile-response": token}, context) {
    const isVerified = await isTurnstileTokenValid(
      token,
      context.request.headers.get("CF-Connecting-IP") ?? undefined,
      context.url.hostname,
    );

    if (!isVerified) {
      throw new ActionError({
        code: "FORBIDDEN",
        message: "Verification failed, please try again.",
      });
    }

    try {
      const confirmationToken = await createPendingContact(
        env.NEWSLETTER_DB,
        name,
        email,
      );

      // No token is created for subscribed contacts, or for addresses that were
      // sent one within the cooldown window. Report success either way so the
      // response doesn't reveal who is on the list.
      if (confirmationToken === null) {
        return {success: true};
      }

      const confirmUrl = new URL(
        "/newsletter/confirm",
        getSiteOrigin(context.url),
      );
      confirmUrl.searchParams.set("token", confirmationToken);

      await sendTemplateEmail({
        template: "confirm",
        to: email,
        subject: "Confirm your subscription",
        requestUrl: context.url.href,
        tokenValues: {
          confirmUrl: confirmUrl.href,
        },
      });
    } catch (error) {
      console.error("Failed to create pending contact:", error);
      throw new ActionError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Sign up failed, please try again.",
      });
    }

    return {
      success: true,
    };
  },
});
