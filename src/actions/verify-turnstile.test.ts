import {isTurnstileTokenValid} from "./verify-turnstile.ts";

vi.mock("astro:env/server", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the astro:env variable name
  TURNSTILE_SECRET_KEY: "turnstile-secret",
}));

const fetchMock = vi.fn<typeof fetch>();

const respondWith = (body: Record<string, unknown>, init?: ResponseInit) => {
  fetchMock.mockImplementation(async () =>
    Response.json({"error-codes": [], ...body}, init),
  );
};

const getSentBody = () => {
  const body = fetchMock.mock.lastCall?.[1]?.body;
  if (!(body instanceof FormData)) {
    throw new TypeError("Expected fetch to have been called with FormData");
  }

  return body;
};

describe("isTurnstileTokenValid", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DEV", false);
    respondWith({success: true, hostname: "www.hweaver.com"});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  describe("siteverify request", () => {
    test("posts the secret, token and visitor IP to siteverify", async () => {
      await isTurnstileTokenValid("token", "203.0.113.7", "www.hweaver.com");

      expect(fetchMock.mock.lastCall?.[0]).toBe(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      );
      expect(fetchMock.mock.lastCall?.[1]?.method).toBe("POST");

      const body = getSentBody();
      expect(body.get("secret")).toBe("turnstile-secret");
      expect(body.get("response")).toBe("token");
      expect(body.get("remoteip")).toBe("203.0.113.7");
    });

    test("leaves out the IP when there isn't one", async () => {
      await isTurnstileTokenValid("token", undefined, "www.hweaver.com");

      expect(getSentBody().has("remoteip")).toBe(false);
    });
  });

  describe("in production", () => {
    test("accepts a successful token solved on the expected hostname", async () => {
      await expect(
        isTurnstileTokenValid("token", undefined, "www.hweaver.com"),
      ).resolves.toBe(true);
    });

    test("rejects a token solved on a different hostname", async () => {
      respondWith({success: true, hostname: "evil.example"});

      await expect(
        isTurnstileTokenValid("token", undefined, "www.hweaver.com"),
      ).resolves.toBe(false);
    });

    test("rejects an unsuccessful token", async () => {
      respondWith({success: false, hostname: "www.hweaver.com"});

      await expect(
        isTurnstileTokenValid("token", undefined, "www.hweaver.com"),
      ).resolves.toBe(false);
    });

    test("rejects when siteverify responds with an error status", async () => {
      respondWith({success: true, hostname: "www.hweaver.com"}, {status: 500});

      await expect(
        isTurnstileTokenValid("token", undefined, "www.hweaver.com"),
      ).resolves.toBe(false);
    });
  });

  describe("in development", () => {
    beforeEach(() => {
      vi.stubEnv("DEV", true);
    });

    test("skips the hostname check because test keys always report example.com", async () => {
      respondWith({success: true, hostname: "example.com"});

      await expect(
        isTurnstileTokenValid("token", undefined, "localhost"),
      ).resolves.toBe(true);
    });

    test("still rejects an unsuccessful token", async () => {
      respondWith({success: false, hostname: "example.com"});

      await expect(
        isTurnstileTokenValid("token", undefined, "localhost"),
      ).resolves.toBe(false);
    });
  });
});
