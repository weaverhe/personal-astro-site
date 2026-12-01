import {env} from "cloudflare:workers";
import {ActionError, defineAction} from "astro:actions";
import {z} from "astro/zod";
import {createPendingContact} from "../utils/newsletter.ts";
import {fillTemplate} from "../emails/templates.ts";
import {sendEmail} from "../emails/resend.ts";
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

      // For already subscribed contacts, no new token is created and we exit early.
      if (confirmationToken === null) {
        return {success: true};
      }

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
        name,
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
