import type {sendEmail as SendEmail} from "../emails/resend.ts";
import type {createPendingContact as CreatePendingContact} from "../utils/newsletter.ts";
import type {isTurnstileTokenValid as IsTurnstileTokenValid} from "./verify-turnstile.ts";
import {newsletter} from "./newsletter.ts";

const {
  assetsFetch,
  createPendingContact,
  isTurnstileTokenValid,
  newsletterDb,
  sendEmail,
} = vi.hoisted(() => ({
  assetsFetch: vi.fn<(url: URL) => Promise<Response>>(),
  createPendingContact: vi.fn<typeof CreatePendingContact>(),
  isTurnstileTokenValid: vi.fn<typeof IsTurnstileTokenValid>(),
  newsletterDb: {},
  sendEmail: vi.fn<typeof SendEmail>(),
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
vi.mock("../utils/newsletter.ts", () => ({createPendingContact}));
vi.mock("../emails/resend.ts", () => ({sendEmail}));

const confirmationToken = "11111111-2222-3333-4444-555555555555";
const emailTemplate = '<p>Hi %%name%%</p><a href="%%confirmUrl%%">Confirm</a>';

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

describe("newsletter action", () => {
  const fetchMock = vi.fn<(url: URL) => Promise<Response>>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DEV", true);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    isTurnstileTokenValid.mockResolvedValue(true);
    createPendingContact.mockResolvedValue(confirmationToken);
    sendEmail.mockResolvedValue({status: "success", data: {id: "email-id"}});
    fetchMock.mockImplementation(async () => new Response(emailTemplate));
    assetsFetch.mockImplementation(async () => new Response(emailTemplate));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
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
      expect(sendEmail).toHaveBeenCalledOnce();
      expect(getSentEmail()).toMatchObject({
        to: "reader@example.com",
        subject: "Confirm your subscription",
      });
    });

    test("fills the template with the subscriber's name and confirm link", async () => {
      await submit();

      const {html} = getSentEmail();
      expect(html).toContain("<p>Hi Reader</p>");
      expect(html).not.toContain("%%");
    });

    test("builds a confirm link with the encoded email and the stored token", async () => {
      await submit(createFormData("a+b@example.com"));

      const {html} = getSentEmail();
      expect(html).toContain("email=a%2Bb%40example.com&amp;token=");

      const confirmUrl = getConfirmUrl(html);
      expect(confirmUrl.pathname).toBe("/newsletter/confirm");
      expect(confirmUrl.searchParams.get("email")).toBe("a+b@example.com");
      expect(confirmUrl.searchParams.get("token")).toBe(confirmationToken);
    });

    test("builds the confirm link on the request's origin", async () => {
      const localContext = {...context, url: new URL("http://localhost:4321/")};

      await newsletter.orThrow.call(localContext, createFormData());

      const confirmUrl = getConfirmUrl(getSentEmail().html);
      expect(confirmUrl.origin).toBe("http://localhost:4321");
    });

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
  });

  describe("for an already-subscribed contact", () => {
    test("reports success without sending an email", async () => {
      createPendingContact.mockResolvedValue(null);

      const result = await submit();

      // Same response as a new signup, so the form can't reveal who is subscribed
      expect(result).toEqual({success: true});
      expect(fetchMock).not.toHaveBeenCalled();
      expect(assetsFetch).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });
  });

  describe("on failure", () => {
    test("rejects a failed Turnstile check without saving or emailing", async () => {
      isTurnstileTokenValid.mockResolvedValue(false);

      await expect(submit()).rejects.toMatchObject({code: "FORBIDDEN"});
      expect(createPendingContact).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test("does not send an email when the contact cannot be saved", async () => {
      createPendingContact.mockRejectedValue(new Error("D1 unavailable"));

      await expect(submit()).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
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
      });
    });

    test("does not send an email when the template cannot be fetched", async () => {
      fetchMock.mockImplementation(
        async () => new Response("Not found", {status: 404}),
      );

      await expect(submit()).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
      });
      expect(sendEmail).not.toHaveBeenCalled();
    });
  });
});
