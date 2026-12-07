// The leading underscore keeps Astro from treating this file as a route
import {experimental_AstroContainer as AstroContainer} from "astro/container";
import {JSDOM} from "jsdom";
import type {
  checkUnsubscribeToken as CheckUnsubscribeToken,
  fetchContact as FetchContact,
  unsubscribeContact as UnsubscribeContact,
} from "../../emails/database.ts";
import {createContact} from "../../emails/database.fixtures.ts";
import UnsubscribePage from "./unsubscribe.astro";

const {checkUnsubscribeToken, fetchContact, newsletterDb, unsubscribeContact} =
  vi.hoisted(() => ({
    checkUnsubscribeToken: vi.fn<typeof CheckUnsubscribeToken>(),
    fetchContact: vi.fn<typeof FetchContact>(),
    newsletterDb: {},
    unsubscribeContact: vi.fn<typeof UnsubscribeContact>(),
  }));

vi.mock("cloudflare:workers", () => ({
  env: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the Wrangler binding name
    NEWSLETTER_DB: newsletterDb,
  },
}));

vi.mock("../../emails/database.ts", () => ({
  checkUnsubscribeToken,
  fetchContact,
  unsubscribeContact,
}));

const unsubscribeToken = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

const createPageUrl = (token?: string) => {
  const url = new URL("https://www.hweaver.com/newsletter/unsubscribe");
  if (token !== undefined) {
    url.searchParams.set("token", token);
  }

  return url;
};

const renderPage = async (request: Request) => {
  const container = await AstroContainer.create();
  return container.renderToResponse(UnsubscribePage, {request});
};

// Shaped like the request a mail provider sends (RFC 8058, section 3.2)
const postOneClick = async (token?: string) =>
  renderPage(
    new Request(createPageUrl(token), {
      method: "POST",
      headers: {"Content-Type": "application/x-www-form-urlencoded"},
      body: "List-Unsubscribe=One-Click",
    }),
  );

const visitPage = async (token?: string) =>
  renderPage(new Request(createPageUrl(token)));

describe("unsubscribe page", () => {
  beforeEach(() => {
    checkUnsubscribeToken.mockResolvedValue({
      status: "subscribed",
      unsubscribeToken,
    });
    fetchContact.mockResolvedValue(
      createContact({status: "subscribed", unsubscribeToken}),
    );
    unsubscribeContact.mockResolvedValue(
      createContact({status: "unsubscribed"}),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("one-click unsubscribe (POST)", () => {
    test("checks the token from the URL", async () => {
      await postOneClick(unsubscribeToken);

      expect(checkUnsubscribeToken).toHaveBeenCalledWith(
        newsletterDb,
        unsubscribeToken,
      );
    });

    test("unsubscribes the contact that owns the token", async () => {
      await postOneClick(unsubscribeToken);

      expect(fetchContact).toHaveBeenCalledWith(newsletterDb, {
        unsubscribeToken,
      });
      expect(unsubscribeContact).toHaveBeenCalledOnce();
      expect(unsubscribeContact).toHaveBeenCalledWith(
        newsletterDb,
        "reader@example.com",
      );
    });

    // RFC 8058, section 3.1: "The mail sender MUST NOT return an HTTPS redirect"
    test("responds 200 without redirecting", async () => {
      const response = await postOneClick(unsubscribeToken);

      expect(response.status).toBe(200);
      expect(response.headers.has("Location")).toBe(false);
    });

    test("responds 404 without a database lookup when the token is missing", async () => {
      const response = await postOneClick();

      expect(response.status).toBe(404);
      expect(checkUnsubscribeToken).not.toHaveBeenCalled();
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    test("responds 404 without unsubscribing when no contact has the token", async () => {
      checkUnsubscribeToken.mockResolvedValue(null);

      const response = await postOneClick(unsubscribeToken);

      expect(response.status).toBe(404);
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    test("responds 404 without unsubscribing when the contact already unsubscribed", async () => {
      checkUnsubscribeToken.mockResolvedValue({
        status: "unsubscribed",
        unsubscribeToken,
      });

      const response = await postOneClick(unsubscribeToken);

      expect(response.status).toBe(404);
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    test("responds 404 without unsubscribing when the contact lookup finds nothing", async () => {
      fetchContact.mockResolvedValue(null);

      const response = await postOneClick(unsubscribeToken);

      expect(response.status).toBe(404);
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });
  });

  describe("visiting the page (GET)", () => {
    // RFC 8058, section 1: anti-spam software fetches header URLs automatically
    test("never unsubscribes, so link scanners can't unsubscribe anyone", async () => {
      const response = await visitPage(unsubscribeToken);

      expect(response.status).toBe(200);
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    test("responds 400 without a token", async () => {
      const response = await visitPage();

      expect(response.status).toBe(400);
      expect(checkUnsubscribeToken).not.toHaveBeenCalled();
    });

    test("responds 404 when no contact has the token", async () => {
      checkUnsubscribeToken.mockResolvedValue(null);

      const response = await visitPage(unsubscribeToken);

      expect(response.status).toBe(404);
    });

    test("responds 404 when the contact already unsubscribed", async () => {
      checkUnsubscribeToken.mockResolvedValue({
        status: "unsubscribed",
        unsubscribeToken,
      });

      const response = await visitPage(unsubscribeToken);

      expect(response.status).toBe(404);
    });

    // The action name and field names are the contract with src/actions/unsubscribe.ts
    test("renders the unsubscribe form with the contact's email and token", async () => {
      const response = await visitPage(unsubscribeToken);
      const {document} = new JSDOM(await response.text()).window;

      expect(
        document.querySelector<HTMLElement>("action-form")?.dataset.actionName,
      ).toBe("unsubscribe");
      expect(
        document.querySelector<HTMLInputElement>("input[name='email']")?.value,
      ).toBe("reader@example.com");
      expect(
        document.querySelector<HTMLInputElement>("input[name='token']")?.value,
      ).toBe(unsubscribeToken);
    });
  });
});
