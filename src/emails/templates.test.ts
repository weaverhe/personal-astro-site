import type {sendEmail as SendEmail} from "./resend.ts";
import {fillTemplate, sendTemplateEmail, token} from "./templates.ts";

const {assetsFetch, sendEmail} = vi.hoisted(() => ({
  assetsFetch: vi.fn<(url: URL) => Promise<Response>>(),
  sendEmail: vi.fn<typeof SendEmail>(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the Wrangler binding name
    ASSETS: {fetch: assetsFetch},
  },
}));

vi.mock("./resend.ts", () => ({sendEmail}));

describe("token", () => {
  test("returns the token string for a given key", () => {
    expect(token("name")).toBe("%%name%%");
    expect(token("confirmUrl")).toBe("%%confirmUrl%%");
  });
});

describe("fillTemplate", () => {
  test("replaces tokens with values", () => {
    const template = "Hello %%name%%, please confirm at %%confirmUrl%%.";
    const values = {name: "Alice", confirmUrl: "https://example.com"};
    const result = fillTemplate("confirm", template, values);
    expect(result).toBe("Hello Alice, please confirm at https://example.com.");
  });

  test("errors when a required token is missing", () => {
    const template = "Hello %%name%%, please confirm at %%confirmUrl%%.";
    const values = {name: "Alice"};
    // @ts-expect-error: confirmUrl is missing from values to test error behavior
    expect(() => fillTemplate("confirm", template, values)).toThrow(
      "Missing value for token: confirmUrl",
    );
  });

  test("replaces multiple occurrences of the same token", () => {
    const template =
      "Hello %%name%%, %%name%% please confirm at %%confirmUrl%%.";
    const values = {name: "Alice", confirmUrl: "https://example.com"};
    const result = fillTemplate("confirm", template, values);
    expect(result).toBe(
      "Hello Alice, Alice please confirm at https://example.com.",
    );
  });

  test("escapes HTML characters in values", () => {
    const template = "Hello %%name%%, please confirm at %%confirmUrl%%.";
    const values = {
      name: "<Alice>",
      confirmUrl: "https://example.com?param=<value>",
    };
    const result = fillTemplate("confirm", template, values);
    expect(result).toBe(
      "Hello &lt;Alice&gt;, please confirm at https://example.com?param=&lt;value&gt;.",
    );
  });

  test("Escapes & in URLs inside attributes", () => {
    const template = '<a href="%%confirmUrl%%">Confirm</a>';
    const values = {
      name: "Alice",
      confirmUrl: "https://example.com?param=1&other=2",
    };
    const result = fillTemplate("confirm", template, values);
    expect(result).toBe(
      '<a href="https://example.com?param=1&amp;other=2">Confirm</a>',
    );
  });

  test("does not replace tokens that appear inside values", () => {
    const template = "Hello %%name%%, please confirm at %%confirmUrl%%.";
    const values = {name: "Alice %%name%%", confirmUrl: "https://example.com"};
    const result = fillTemplate("confirm", template, values);
    expect(result).toBe(
      "Hello Alice %%name%%, please confirm at https://example.com.",
    );
  });
});

describe("sendTemplateEmail", () => {
  const fetchMock = vi.fn<(url: URL) => Promise<Response>>();
  const confirmTemplate =
    '<p>Hi %%name%%</p><a href="%%confirmUrl%%">Confirm</a>';

  const confirmOptions = {
    template: "confirm",
    to: "reader@example.com",
    subject: "Confirm your subscription",
    requestUrl: "https://www.hweaver.com/",
    tokenValues: {
      name: "Reader",
      confirmUrl: "https://www.hweaver.com/newsletter/confirm?email=a&token=b",
    },
  } as const;

  const welcomeTemplate = "<p>Hi %%name%%</p><p>%%unsubscribeUrl%%</p>";
  const respondWithWelcomeTemplate = () =>
    fetchMock.mockImplementation(async () => new Response(welcomeTemplate));

  const welcomeOptions = {
    template: "welcome",
    to: "reader@example.com",
    subject: "Welcome to the Newsletter",
    requestUrl: "https://www.hweaver.com/",
    tokenValues: {
      name: "Reader",
      unsubscribeUrl:
        "https://www.hweaver.com/newsletter/unsubscribe?token=unsub-token",
    },
  } as const;

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DEV", true);

    sendEmail.mockResolvedValue({id: "email-id"});
    fetchMock.mockImplementation(async () => new Response(confirmTemplate));
    assetsFetch.mockImplementation(async () => new Response(confirmTemplate));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe("fetching the template", () => {
    test("fetches from the dev server in development", async () => {
      await sendTemplateEmail(confirmOptions);

      expect(fetchMock).toHaveBeenCalledWith(
        new URL("https://www.hweaver.com/emails/confirm/"),
      );
      expect(assetsFetch).not.toHaveBeenCalled();
    });

    test("fetches from static assets in production", async () => {
      vi.stubEnv("DEV", false);

      await sendTemplateEmail(confirmOptions);

      expect(assetsFetch).toHaveBeenCalledWith(
        new URL("https://www.hweaver.com/emails/confirm/"),
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    test("uses only the request URL's origin, dropping its path and query", async () => {
      await sendTemplateEmail({
        ...confirmOptions,
        requestUrl: "http://localhost:4321/newsletter/confirm?email=a&token=b",
      });

      expect(fetchMock).toHaveBeenCalledWith(
        new URL("http://localhost:4321/emails/confirm/"),
      );
    });

    test("fetches the page matching the template name", async () => {
      respondWithWelcomeTemplate();

      await sendTemplateEmail(welcomeOptions);

      expect(fetchMock).toHaveBeenCalledWith(
        new URL("https://www.hweaver.com/emails/welcome/"),
      );
    });
  });

  describe("sending the email", () => {
    test("sends the filled template to the recipient with the subject", async () => {
      await sendTemplateEmail(confirmOptions);

      expect(sendEmail).toHaveBeenCalledOnce();
      expect(sendEmail).toHaveBeenCalledWith({
        to: "reader@example.com",
        subject: "Confirm your subscription",
        html: '<p>Hi Reader</p><a href="https://www.hweaver.com/newsletter/confirm?email=a&amp;token=b">Confirm</a>',
      });
    });

    // The URL becomes the List-Unsubscribe headers in sendEmail
    test("passes the unsubscribe URL along when the template has one", async () => {
      respondWithWelcomeTemplate();

      await sendTemplateEmail(welcomeOptions);

      expect(sendEmail.mock.lastCall?.[0].unsubscribeUrl).toBe(
        "https://www.hweaver.com/newsletter/unsubscribe?token=unsub-token",
      );
    });

    test("passes no unsubscribe URL when the template has none", async () => {
      await sendTemplateEmail(confirmOptions);

      expect(sendEmail.mock.lastCall?.[0].unsubscribeUrl).toBeUndefined();
    });
  });

  describe("on failure", () => {
    test("throws with the status text when the template cannot be fetched", async () => {
      fetchMock.mockImplementation(
        async () =>
          new Response("Not found", {status: 404, statusText: "Not Found"}),
      );

      await expect(sendTemplateEmail(confirmOptions)).rejects.toThrow(
        "Failed to fetch email template: Not Found",
      );
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test("does not send when the fetched template has a token with no value", async () => {
      respondWithWelcomeTemplate();

      await expect(sendTemplateEmail(confirmOptions)).rejects.toThrow(
        "Missing value for token: unsubscribeUrl",
      );
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test("lets errors from sendEmail propagate", async () => {
      const error = new Error("Resend unavailable");
      sendEmail.mockRejectedValue(error);

      await expect(sendTemplateEmail(confirmOptions)).rejects.toBe(error);
    });
  });
});
