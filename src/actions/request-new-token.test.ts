import type {sendEmail as SendEmail} from "../emails/resend.ts";
import type {
  fetchContactByEmail as FetchContactByEmail,
  updateContactByEmail as UpdateContactByEmail,
} from "../utils/newsletter.ts";
import type {isTurnstileTokenValid as IsTurnstileTokenValid} from "./verify-turnstile.ts";
import {requestNewToken} from "./request-new-token.ts";

const {
  assetsFetch,
  fetchContactByEmail,
  isTurnstileTokenValid,
  newsletterDb,
  sendEmail,
  updateContactByEmail,
} = vi.hoisted(() => ({
  assetsFetch: vi.fn<(url: URL) => Promise<Response>>(),
  fetchContactByEmail: vi.fn<typeof FetchContactByEmail>(),
  isTurnstileTokenValid: vi.fn<typeof IsTurnstileTokenValid>(),
  newsletterDb: {},
  sendEmail: vi.fn<typeof SendEmail>(),
  updateContactByEmail: vi.fn<typeof UpdateContactByEmail>(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the Wrangler binding name
    NEWSLETTER_DB: newsletterDb,
    // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the Wrangler binding name
    ASSETS: {fetch: assetsFetch},
  },
}));

vi.mock("./verify-turnstile.ts", () => ({isTurnstileTokenValid}));
vi.mock("../utils/newsletter.ts", () => ({
  fetchContactByEmail,
  updateContactByEmail,
}));
vi.mock("../emails/resend.ts", () => ({sendEmail}));

const confirmationToken = "11111111-2222-3333-4444-555555555555";
const now = new Date("2026-01-15T12:00:00.000Z");
const emailTemplate = '<p>Hi %%name%%</p><a href="%%confirmUrl%%">Confirm</a>';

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
  const email = sendEmail.mock.lastCall?.[0];
  if (email === undefined) {
    throw new Error("Expected sendEmail to have been called");
  }

  return email;
};

const getConfirmUrl = (html: string) => {
  const href = /href="(?<href>[^"]+)"/v.exec(html)?.groups?.href;
  if (href === undefined) {
    throw new Error("Expected the email to contain a confirm link");
  }

  return new URL(href.replaceAll("&amp;", "&"));
};

describe("requestNewToken action", () => {
  const fetchMock = vi.fn<(url: URL) => Promise<Response>>();

  beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(now);
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DEV", true);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(crypto, "randomUUID").mockReturnValue(confirmationToken);

    isTurnstileTokenValid.mockResolvedValue(true);
    updateContactByEmail.mockResolvedValue({});
    fetchContactByEmail.mockResolvedValue({name: "Reader"});
    sendEmail.mockResolvedValue({status: "success", data: {id: "email-id"}});
    fetchMock.mockImplementation(async () => new Response(emailTemplate));
    assetsFetch.mockImplementation(async () => new Response(emailTemplate));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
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

      expect(sendEmail).toHaveBeenCalledOnce();
      expect(getSentEmail()).toMatchObject({
        to: "reader@example.com",
        subject: "Confirm your subscription",
      });
    });

    test("builds a confirm link on the request's origin with the encoded email and the saved token", async () => {
      const localContext = {...context, url: new URL("http://localhost:4321/")};

      await requestNewToken.orThrow.call(
        localContext,
        createFormData({email: "a+b@example.com"}),
      );

      const {html} = getSentEmail();
      expect(html).toContain("email=a%2Bb%40example.com&amp;token=");

      const confirmUrl = getConfirmUrl(html);
      expect(confirmUrl.origin).toBe("http://localhost:4321");
      expect(confirmUrl.pathname).toBe("/newsletter/confirm");
      expect(confirmUrl.searchParams.get("email")).toBe("a+b@example.com");
      expect(confirmUrl.searchParams.get("token")).toBe(confirmationToken);
    });

    test("fills the template with the stored contact's name", async () => {
      await submit();

      const {html} = getSentEmail();
      expect(fetchContactByEmail).toHaveBeenCalledWith(
        newsletterDb,
        "reader@example.com",
      );
      expect(html).toContain("<p>Hi Reader</p>");
      expect(html).not.toContain("%%");
    });

    test("reports success", async () => {
      const result = await submit();

      expect(result).toEqual({success: true});
    });
  });

  describe("template source and contact lookup", () => {
    test("fetches the email template from the dev server in development", async () => {
      await submit();

      expect(fetchMock).toHaveBeenCalledWith(
        new URL("https://www.hweaver.com/emails/confirm/"),
      );
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    test("fetches the email template from static assets in production", async () => {
      vi.stubEnv("DEV", false);

      await submit();

      expect(assetsFetch).toHaveBeenCalledWith(
        new URL("https://www.hweaver.com/emails/confirm/"),
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    test("uses an empty name when the contact lookup returns nothing", async () => {
      fetchContactByEmail.mockResolvedValue(null);

      await submit();

      expect(getSentEmail().html).toContain("<p>Hi </p>");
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
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test("does not send an email when the template cannot be fetched", async () => {
      fetchMock.mockImplementation(
        async () => new Response("Not found", {status: 404}),
      );

      await expect(submit()).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to request a new confirmation token.",
      });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test("reports an error when the email fails to send", async () => {
      sendEmail.mockResolvedValue({
        status: "error",
        error: new Error("Resend unavailable"),
      });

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
      expect(sendEmail).not.toHaveBeenCalled();
    });
  });
});
