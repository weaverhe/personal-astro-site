import type {
  fetchContactByEmail as FetchContactByEmail,
  updateContactByEmail as UpdateContactByEmail,
} from "../emails/database.ts";
import type {sendTemplateEmail as SendTemplateEmail} from "../emails/templates.ts";
import type {isTurnstileTokenValid as IsTurnstileTokenValid} from "./verify-turnstile.ts";
import {requestNewToken} from "./request-new-token.ts";

const {
  fetchContactByEmail,
  isTurnstileTokenValid,
  newsletterDb,
  sendTemplateEmail,
  updateContactByEmail,
} = vi.hoisted(() => ({
  fetchContactByEmail: vi.fn<typeof FetchContactByEmail>(),
  isTurnstileTokenValid: vi.fn<typeof IsTurnstileTokenValid>(),
  newsletterDb: {},
  sendTemplateEmail: vi.fn<typeof SendTemplateEmail>(),
  updateContactByEmail: vi.fn<typeof UpdateContactByEmail>(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the Wrangler binding name
    NEWSLETTER_DB: newsletterDb,
  },
}));

vi.mock("./verify-turnstile.ts", () => ({isTurnstileTokenValid}));
vi.mock("../emails/database.ts", () => ({
  fetchContactByEmail,
  updateContactByEmail,
}));
vi.mock("../emails/templates.ts", () => ({sendTemplateEmail}));

const confirmationToken = "11111111-2222-3333-4444-555555555555";
const now = new Date("2026-01-15T12:00:00.000Z");

const context = {
  url: new URL("https://www.hweaver.com/"),
  request: new Request("https://www.hweaver.com/_actions/requestNewToken", {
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
  requestNewToken.orThrow.call(context, formData);

const getSentEmail = () => {
  const options = sendTemplateEmail.mock.lastCall?.[0];
  if (options === undefined) {
    throw new Error("Expected sendTemplateEmail to have been called");
  }

  return options;
};

const getConfirmUrl = () => new URL(getSentEmail().tokenValues.confirmUrl);

describe("requestNewToken action", () => {
  beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(now);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(crypto, "randomUUID").mockReturnValue(confirmationToken);

    isTurnstileTokenValid.mockResolvedValue(true);
    updateContactByEmail.mockResolvedValue({});
    fetchContactByEmail.mockResolvedValue({name: "Reader"});
    sendTemplateEmail.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe("on a valid request", () => {
    test("saves a new token that expires in 24 hours", async () => {
      await submit();

      expect(updateContactByEmail).toHaveBeenCalledWith(
        newsletterDb,
        "reader@example.com",
        {
          confirmationToken,
          tokenExpiration: "2026-01-16T12:00:00.000Z",
        },
      );
    });

    test("sends the confirmation email to the submitted address", async () => {
      await submit();

      expect(sendTemplateEmail).toHaveBeenCalledOnce();
      expect(getSentEmail()).toMatchObject({
        template: "confirm",
        to: "reader@example.com",
        subject: "Confirm your subscription",
      });
    });

    test("builds a confirm link on the request's origin with the email and the saved token", async () => {
      const localContext = {...context, url: new URL("http://localhost:4321/")};

      await requestNewToken.orThrow.call(
        localContext,
        createFormData({email: "a+b@example.com"}),
      );

      const confirmUrl = getConfirmUrl();
      expect(confirmUrl.origin).toBe("http://localhost:4321");
      expect(confirmUrl.pathname).toBe("/newsletter/confirm");
      expect(confirmUrl.searchParams.get("email")).toBe("a+b@example.com");
      expect(confirmUrl.searchParams.get("token")).toBe(confirmationToken);
    });

    test("passes the stored contact's name to the template", async () => {
      await submit();

      expect(fetchContactByEmail).toHaveBeenCalledWith(
        newsletterDb,
        "reader@example.com",
      );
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
      fetchContactByEmail.mockResolvedValue(null);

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
      );
    });

    test("omits the IP when the CF-Connecting-IP header is missing", async () => {
      const noIpContext = {
        ...context,
        request: new Request(
          "https://www.hweaver.com/_actions/requestNewToken",
        ),
      };

      await requestNewToken.orThrow.call(noIpContext, createFormData());

      expect(isTurnstileTokenValid).toHaveBeenCalledWith(
        "turnstile-token",
        undefined,
      );
    });
  });

  describe("on failure", () => {
    test("rejects a failed Turnstile check without saving or emailing", async () => {
      isTurnstileTokenValid.mockResolvedValue(false);

      await expect(submit()).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "Verification failed, please try again.",
      });
      expect(updateContactByEmail).not.toHaveBeenCalled();
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });

    test("reports an error when the email cannot be sent", async () => {
      sendTemplateEmail.mockRejectedValue(
        new Error("Failed to fetch email template: Not Found"),
      );

      await expect(submit()).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to request a new confirmation token.",
      });
    });

    test("does not send an email when the token cannot be saved", async () => {
      updateContactByEmail.mockRejectedValue(new Error("D1 unavailable"));

      await expect(submit()).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to request a new confirmation token.",
      });
      expect(sendTemplateEmail).not.toHaveBeenCalled();
    });
  });
});
