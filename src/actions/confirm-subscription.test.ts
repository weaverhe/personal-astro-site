import type {
  fetchContact as FetchContact,
  updateContact as UpdateContact,
} from "../emails/database.ts";
import type {sendTemplateEmail as SendTemplateEmail} from "../emails/templates.ts";
import {createContact} from "../emails/database.fixtures.ts";
import type {isTurnstileTokenValid as IsTurnstileTokenValid} from "./verify-turnstile.ts";
import {confirmSubscription} from "./confirm-subscription.ts";

const {
  fetchContact,
  isTurnstileTokenValid,
  newsletterDb,
  sendTemplateEmail,
  updateContact,
} = vi.hoisted(() => ({
  fetchContact: vi.fn<typeof FetchContact>(),
  isTurnstileTokenValid: vi.fn<typeof IsTurnstileTokenValid>(),
  newsletterDb: {},
  sendTemplateEmail: vi.fn<typeof SendTemplateEmail>(),
  updateContact: vi.fn<typeof UpdateContact>(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the Wrangler binding name
    NEWSLETTER_DB: newsletterDb,
  },
}));

vi.mock("./verify-turnstile.ts", () => ({isTurnstileTokenValid}));
vi.mock("../emails/database.ts", () => ({
  fetchContact,
  updateContact,
}));
vi.mock("../emails/templates.ts", () => ({sendTemplateEmail}));

const unsubscribeToken = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const now = new Date("2026-01-15T12:00:00.000Z");

const context = {
  url: new URL("https://www.hweaver.com/"),
  request: new Request("https://www.hweaver.com/_actions/confirmSubscription", {
    headers: {"CF-Connecting-IP": "203.0.113.7"},
  }),
};

const createFormData = ({email = "reader@example.com"} = {}) => {
  const formData = new FormData();
  formData.append("email", email);
  formData.append("cf-turnstile-response", "turnstile-token");
  return formData;
};

const submit = async (formData = createFormData()) =>
  confirmSubscription.orThrow.call(context, formData);

const getUpdates = () => {
  const updates = updateContact.mock.lastCall?.[2];
  if (updates === undefined) {
    throw new Error("Expected updateContact to have been called");
  }

  return updates;
};

const getSentEmail = () => {
  const options = sendTemplateEmail.mock.lastCall?.[0];
  if (options === undefined) {
    throw new Error("Expected sendTemplateEmail to have been called");
  }

  return options;
};

const getUnsubscribeUrl = () =>
  new URL(getSentEmail().tokenValues.unsubscribeUrl);

describe("confirmSubscription action", () => {
  beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(now);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(crypto, "randomUUID").mockReturnValue(unsubscribeToken);

    isTurnstileTokenValid.mockResolvedValue(true);
    updateContact.mockResolvedValue(createContact({status: "subscribed"}));
    fetchContact.mockResolvedValue(createContact({status: "subscribed"}));
    sendTemplateEmail.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe("on a valid request", () => {
    test("only updates the submitted contact while it is still pending", async () => {
      await submit();

      expect(updateContact).toHaveBeenCalledOnce();
      expect(updateContact.mock.lastCall?.[0]).toBe(newsletterDb);
      expect(updateContact.mock.lastCall?.[1]).toEqual({
        email: "reader@example.com",
        status: "pending",
      });
    });

    test("marks the contact as subscribed and records when it was confirmed", async () => {
      await submit();

      expect(getUpdates()).toMatchObject({
        status: "subscribed",
        confirmedAt: "2026-01-15T12:00:00.000Z",
      });
    });

    test("clears the confirmation token with null so the UNIQUE column accepts every confirmed contact", async () => {
      await submit();

      expect(getUpdates()).toHaveProperty("confirmationToken");
      expect(getUpdates().confirmationToken).toBeNull();
    });

    test("clears the token expiration with null", async () => {
      await submit();

      expect(getUpdates()).toHaveProperty("tokenExpiration");
      expect(getUpdates().tokenExpiration).toBeNull();
    });

    test("saves a new unsubscribe token", async () => {
      await submit();

      expect(getUpdates().unsubscribeToken).toBe(unsubscribeToken);
    });

    test("sends the welcome email to the submitted address", async () => {
      await submit();

      expect(sendTemplateEmail).toHaveBeenCalledOnce();
      expect(getSentEmail()).toMatchObject({
        template: "welcome",
        to: "reader@example.com",
        subject: "Welcome to the Newsletter",
      });
    });

    test("puts an unsubscribe link with the saved token in the welcome email", async () => {
      await submit();

      const unsubscribeUrl = getUnsubscribeUrl();
      expect(unsubscribeUrl.pathname).toBe("/newsletter/unsubscribe");
      expect(unsubscribeUrl.searchParams.get("token")).toBe(
        getUpdates().unsubscribeToken,
      );
    });

    test("builds the unsubscribe link on the request's origin in development", async () => {
      vi.stubEnv("DEV", true);
      const localContext = {...context, url: new URL("http://localhost:4321/")};

      await confirmSubscription.orThrow.call(localContext, createFormData());

      expect(getUnsubscribeUrl().origin).toBe("http://localhost:4321");
    });

    test("builds the unsubscribe link on the site's origin in production", async () => {
      vi.stubEnv("DEV", false);
      vi.stubEnv("SITE", "https://www.hweaver.com");
      const workersDevContext = {
        ...context,
        url: new URL("https://my-astro-site.example.workers.dev/"),
      };

      await confirmSubscription.orThrow.call(
        workersDevContext,
        createFormData(),
      );

      expect(getUnsubscribeUrl().origin).toBe("https://www.hweaver.com");
    });

    test("passes the stored contact's name to the template", async () => {
      await submit();

      expect(fetchContact).toHaveBeenCalledWith(newsletterDb, {
        email: "reader@example.com",
      });
      expect(getSentEmail().tokenValues.name).toBe("Reader");
    });

    test("passes the request URL so the template is fetched from the same site", async () => {
      await submit();

      expect(getSentEmail().requestUrl).toBe("https://www.hweaver.com/");
    });

    test("reports success", async () => {
      const result = await submit();

      expect(result).toEqual({success: true});
    });
  });

  describe("contact lookup", () => {
    test("uses an empty name when the contact lookup returns nothing", async () => {
      fetchContact.mockResolvedValue(null);

      await submit();

      expect(getSentEmail().tokenValues.name).toBe("");
    });
  });

  describe("input and verification", () => {
    test("rejects an invalid email without checking Turnstile", async () => {
      await expect(
        submit(createFormData({email: "not-an-email"})),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        fields: {email: ["Please enter a valid email."]},
      });
      expect(isTurnstileTokenValid).not.toHaveBeenCalled();
    });

    test("rejects a request without a Turnstile response", async () => {
      const formData = new FormData();
      formData.append("email", "reader@example.com");

      await expect(submit(formData)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        fields: {
          "cf-turnstile-response": ["Please complete the verification"],
        },
      });
      expect(isTurnstileTokenValid).not.toHaveBeenCalled();
    });

    test("passes the visitor's IP to Turnstile", async () => {
      await submit();

      expect(isTurnstileTokenValid).toHaveBeenCalledWith(
        "turnstile-token",
        "203.0.113.7",
        "www.hweaver.com",
      );
    });

    test("omits the IP when the CF-Connecting-IP header is missing", async () => {
      const noIpContext = {
        ...context,
        request: new Request(
          "https://www.hweaver.com/_actions/confirmSubscription",
        ),
      };

      await confirmSubscription.orThrow.call(noIpContext, createFormData());

      expect(isTurnstileTokenValid).toHaveBeenCalledWith(
        "turnstile-token",
        undefined,
        "www.hweaver.com",
      );
    });
  });

  describe("on failure", () => {
    test("rejects a failed Turnstile check without updating or emailing", async () => {
      isTurnstileTokenValid.mockResolvedValue(false);

      await expect(submit()).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "Verification failed, please try again.",
      });
      expect(updateContact).not.toHaveBeenCalled();
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });

    test("reports not found without emailing when no pending contact matches", async () => {
      updateContact.mockResolvedValue(null);

      await expect(submit()).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Failed to update contact, please try again.",
      });
      expect(fetchContact).not.toHaveBeenCalled();
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });

    test("does not send a welcome email when the database update throws", async () => {
      updateContact.mockRejectedValue(
        new Error(
          "D1_ERROR: UNIQUE constraint failed: contacts.confirmationToken",
        ),
      );

      await expect(submit()).rejects.toThrow(
        "UNIQUE constraint failed: contacts.confirmationToken",
      );
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });

    test("still reports success and logs the error when the welcome email fails", async () => {
      const emailError = new Error("Failed to fetch email template: Not Found");
      sendTemplateEmail.mockRejectedValue(emailError);

      const result = await submit();

      expect(result).toEqual({success: true});
      expect(console.error).toHaveBeenCalledWith(emailError);
    });

    test("still reports success and logs the error when the contact lookup fails", async () => {
      const lookupError = new Error("D1 unavailable");
      fetchContact.mockRejectedValue(lookupError);

      const result = await submit();

      expect(result).toEqual({success: true});
      expect(console.error).toHaveBeenCalledWith(lookupError);
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });
  });
});
