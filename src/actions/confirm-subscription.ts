import {env} from "cloudflare:workers";
import {defineAction, ActionError} from "astro:actions";
import {z} from "astro/zod";
import {fetchContact, updateContact} from "../emails/database.ts";
import {sendTemplateEmail} from "../emails/templates.ts";
import {getSiteOrigin} from "../emails/utils.ts";
import {isTurnstileTokenValid} from "./verify-turnstile.ts";

export const confirmSubscription = defineAction({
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
      context.url.hostname,
    );

    if (!isVerified) {
      throw new ActionError({
        code: "FORBIDDEN",
        message: "Verification failed, please try again.",
      });
    }

    const unsubscribeToken = crypto.randomUUID();

    const updatedContact = await updateContact(
      env.NEWSLETTER_DB,
      {email, status: "pending"},
      {
        status: "subscribed",
        confirmedAt: new Date().toISOString(),
        tokenExpiration: null,
        confirmationToken: null,
        unsubscribeToken,
      },
    );

    if (!updatedContact) {
      throw new ActionError({
        code: "NOT_FOUND",
        message: "Failed to update contact, please try again.",
      });
    }

    try {
      const userInfo = await fetchContact(env.NEWSLETTER_DB, {
        email,
      });
      const unsubscribeUrl = new URL(
        "/newsletter/unsubscribe",
        getSiteOrigin(context.url),
      );
      unsubscribeUrl.searchParams.set("token", unsubscribeToken);

      await sendTemplateEmail({
        template: "welcome",
        to: email,
        subject: "Welcome to the Newsletter",
        requestUrl: context.url.href,
        tokenValues: {
          name: userInfo?.name ?? "",
          unsubscribeUrl: unsubscribeUrl.href,
        },
      });
    } catch (error) {
      console.error(error);
    }

    return {
      success: true,
    };
  },
});
