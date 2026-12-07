import type {
  fetchContact as FetchContact,
  unsubscribeContact as UnsubscribeContact,
} from "../emails/database.ts";
import {createContact} from "../emails/database.fixtures.ts";
import type {isTurnstileTokenValid as IsTurnstileTokenValid} from "./verify-turnstile.ts";
import {unsubscribe} from "./unsubscribe.ts";

const {fetchContact, isTurnstileTokenValid, newsletterDb, unsubscribeContact} =
  vi.hoisted(() => ({
    fetchContact: vi.fn<typeof FetchContact>(),
    isTurnstileTokenValid: vi.fn<typeof IsTurnstileTokenValid>(),
    newsletterDb: {},
    unsubscribeContact: vi.fn<typeof UnsubscribeContact>(),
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
  unsubscribeContact,
}));

const unsubscribeToken = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

const context = {
  url: new URL("https://www.hweaver.com/"),
  request: new Request("https://www.hweaver.com/_actions/unsubscribe", {
    headers: {"CF-Connecting-IP": "203.0.113.7"},
  }),
};

const createFormData = ({
  email = "reader@example.com",
  token = unsubscribeToken,
} = {}) => {
  const formData = new FormData();
  formData.append("email", email);
  formData.append("token", token);
  formData.append("cf-turnstile-response", "turnstile-token");
  return formData;
};

const submit = async (formData = createFormData()) =>
  unsubscribe.orThrow.call(context, formData);

describe("unsubscribe action", () => {
  beforeEach(() => {
    isTurnstileTokenValid.mockResolvedValue(true);
    fetchContact.mockResolvedValue(
      createContact({status: "subscribed", unsubscribeToken}),
    );
    unsubscribeContact.mockResolvedValue(
      createContact({status: "unsubscribed"}),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe("on a valid request", () => {
    test("looks up the contact by the submitted email", async () => {
      await submit();

      expect(fetchContact).toHaveBeenCalledOnce();
      expect(fetchContact).toHaveBeenCalledWith(newsletterDb, {
        email: "reader@example.com",
      });
    });

    test("unsubscribes the submitted email", async () => {
      await submit();

      expect(unsubscribeContact).toHaveBeenCalledOnce();
      expect(unsubscribeContact).toHaveBeenCalledWith(
        newsletterDb,
        "reader@example.com",
      );
    });

    test("reports success", async () => {
      const result = await submit();

      expect(result).toEqual({success: true});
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

    test("rejects a request without a token", async () => {
      const formData = new FormData();
      formData.append("email", "reader@example.com");
      formData.append("cf-turnstile-response", "turnstile-token");

      await expect(submit(formData)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        fields: {token: ["Invalid token."]},
      });
      expect(isTurnstileTokenValid).not.toHaveBeenCalled();
    });

    test("rejects a request without a Turnstile response", async () => {
      const formData = new FormData();
      formData.append("email", "reader@example.com");
      formData.append("token", unsubscribeToken);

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
        request: new Request("https://www.hweaver.com/_actions/unsubscribe"),
      };

      await unsubscribe.orThrow.call(noIpContext, createFormData());

      expect(isTurnstileTokenValid).toHaveBeenCalledWith(
        "turnstile-token",
        undefined,
        "www.hweaver.com",
      );
    });
  });

  describe("on failure", () => {
    test("rejects a failed Turnstile check without looking up or unsubscribing", async () => {
      isTurnstileTokenValid.mockResolvedValue(false);

      await expect(submit()).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "Verification failed, please try again.",
      });
      expect(fetchContact).not.toHaveBeenCalled();
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    test("reports not found without unsubscribing when no contact has the email", async () => {
      fetchContact.mockResolvedValue(null);

      await expect(submit()).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Contact not found or invalid token.",
      });
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    // The token is what proves the request came from the contact's own email
    test("reports not found without unsubscribing when the token belongs to someone else", async () => {
      await expect(
        submit(createFormData({token: "11111111-2222-3333-4444-555555555555"})),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Contact not found or invalid token.",
      });
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    test("reports not found without unsubscribing when the contact already unsubscribed", async () => {
      fetchContact.mockResolvedValue(
        createContact({status: "unsubscribed", unsubscribeToken: null}),
      );

      await expect(submit()).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Contact not found or invalid token.",
      });
      expect(unsubscribeContact).not.toHaveBeenCalled();
    });

    test("throws when the database update fails", async () => {
      unsubscribeContact.mockRejectedValue(new Error("D1 unavailable"));

      await expect(submit()).rejects.toThrow("D1 unavailable");
    });
  });
});
