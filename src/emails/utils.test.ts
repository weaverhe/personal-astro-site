import {getSiteOrigin} from "./utils.ts";

describe("getSiteOrigin", () => {
  beforeEach(() => {
    vi.stubEnv("SITE", "https://site.example");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("uses the request's origin in development", () => {
    vi.stubEnv("DEV", true);

    expect(
      getSiteOrigin(
        new URL("http://localhost:4321/newsletter/confirm?token=a"),
      ),
    ).toBe("http://localhost:4321");
  });

  test("uses the site URL in production, even when there is a request", () => {
    vi.stubEnv("DEV", false);

    expect(
      getSiteOrigin(new URL("https://my-astro-site.example.workers.dev/")),
    ).toBe("https://site.example");
  });

  test("uses the site URL when there is no request", () => {
    vi.stubEnv("DEV", true);

    expect(getSiteOrigin()).toBe("https://site.example");
  });
});
