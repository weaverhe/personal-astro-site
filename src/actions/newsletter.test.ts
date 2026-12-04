import type {createPendingContact as CreatePendingContact} from "../emails/database.ts";
import type {sendTemplateEmail as SendTemplateEmail} from "../emails/templates.ts";
import type {isTurnstileTokenValid as IsTurnstileTokenValid} from "./verify-turnstile.ts";
import {newsletter} from "./newsletter.ts";

const {
  createPendingContact,
  isTurnstileTokenValid,
  newsletterDb,
  sendTemplateEmail,
} = vi.hoisted(() => ({
  createPendingContact: vi.fn<typeof CreatePendingContact>(),
  isTurnstileTokenValid: vi.fn<typeof IsTurnstileTokenValid>(),
  newsletterDb: {},
  sendTemplateEmail: vi.fn<typeof SendTemplateEmail>(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the Wrangler binding name
    NEWSLETTER_DB: newsletterDb,
  },
}));

vi.mock("./verify-turnstile.ts", () => ({isTurnstileTokenValid}));
vi.mock("../emails/database.ts", () => ({createPendingContact}));
vi.mock("../emails/templates.ts", () => ({sendTemplateEmail}));

const confirmationToken = "11111111-2222-3333-4444-555555555555";

const context = {
  url: new URL("https://www.hweaver.com/"),
  request: new Request("https://www.hweaver.com/_actions/newsletter", {
    headers: {"CF-Connecting-IP": "203.0.113.7"},
  }),
};

const createFormData = (email = "reader@example.com") => {
  const formData = new FormData();
  formData.append("name", "Reader");
  formData.append("email", email);
  formData.append("cf-turnstile-response", "turnstile-token");
  return formData;
};

const submit = async (formData = createFormData()) =>
  newsletter.orThrow.call(context, formData);

const getSentEmail = () => {
  const options = sendTemplateEmail.mock.lastCall?.[0];
  if (options === undefined) {
    throw new Error("Expected sendTemplateEmail to have been called");
  }

  return options;
};

const getConfirmUrl = () => new URL(getSentEmail().tokenValues.confirmUrl);

describe("newsletter action", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    isTurnstileTokenValid.mockResolvedValue(true);
    createPendingContact.mockResolvedValue(confirmationToken);
    sendTemplateEmail.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe("on a valid signup", () => {
    test("creates a pending contact and sends the confirmation email", async () => {
      const result = await submit();

      expect(result).toEqual({success: true});
      expect(createPendingContact).toHaveBeenCalledWith(
        newsletterDb,
        "Reader",
        "reader@example.com",
      );
      expect(sendTemplateEmail).toHaveBeenCalledOnce();
      expect(getSentEmail()).toMatchObject({
        template: "confirm",
        to: "reader@example.com",
        subject: "Confirm your subscription",
      });
    });

    test("builds a confirm link with the stored token", async () => {
      await submit(createFormData("a+b@example.com"));

      const confirmUrl = getConfirmUrl();
      expect(confirmUrl.pathname).toBe("/newsletter/confirm");
      expect(confirmUrl.searchParams.get("token")).toBe(confirmationToken);
    });

    test("builds the confirm link on the request's origin in development", async () => {
      vi.stubEnv("DEV", true);
      const localContext = {...context, url: new URL("http://localhost:4321/")};

      await newsletter.orThrow.call(localContext, createFormData());

      expect(getConfirmUrl().origin).toBe("http://localhost:4321");
    });

    test("builds the confirm link on the site's origin in production", async () => {
      vi.stubEnv("DEV", false);
      vi.stubEnv("SITE", "https://www.hweaver.com");
      const workersDevContext = {
        ...context,
        url: new URL("https://my-astro-site.example.workers.dev/"),
      };

      await newsletter.orThrow.call(workersDevContext, createFormData());

      expect(getConfirmUrl().origin).toBe("https://www.hweaver.com");
    });

    test("passes the request URL so the template is fetched from the same site", async () => {
      await submit();

      expect(getSentEmail().requestUrl).toBe("https://www.hweaver.com/");
    });
  });

  describe("for an already-subscribed contact", () => {
    test("reports success without sending an email", async () => {
      createPendingContact.mockResolvedValue(null);

      const result = await submit();

      // Same response as a new signup, so the form can't reveal who is subscribed
      expect(result).toEqual({success: true});
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });
  });

  describe("on failure", () => {
    test("rejects a failed Turnstile check without saving or emailing", async () => {
      isTurnstileTokenValid.mockResolvedValue(false);

      await expect(submit()).rejects.toMatchObject({code: "FORBIDDEN"});
      expect(createPendingContact).not.toHaveBeenCalled();
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });

    test("does not send an email when the contact cannot be saved", async () => {
      createPendingContact.mockRejectedValue(new Error("D1 unavailable"));

      await expect(submit()).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
      });
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });

    test("reports an error when the email cannot be sent", async () => {
      sendTemplateEmail.mockRejectedValue(
        new Error("Failed to fetch email template: Not Found"),
      );

      await expect(submit()).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: "Sign up failed, please try again.",
      });
    });
  });
});
