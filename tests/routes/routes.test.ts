import {once} from "node:events";
import {readdirSync, readFileSync} from "node:fs";
import {createServer, type AddressInfo} from "node:net";
import {fileURLToPath} from "node:url";
import {preview} from "astro";
import {templateTokens} from "../../src/emails/templates.ts";

vi.mock("cloudflare:workers", () => ({env: {}}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- we don't control this format
vi.mock("astro:env/server", () => ({RESEND_API_KEY: "test-key"}));

const root = new URL("../../", import.meta.url);

const staticRoutes = ["/", "/about", "/contact", "/content", "/workbench"];

// Grab the first entry from each collection to ensure dynamic routes work
const collectionRoutes = ["content", "workbench"].map((collection) => {
  const first = readdirSync(
    new URL(`src/collections/${collection}`, root),
  ).find((file) => file.endsWith(".mdx"));

  return `/${collection}/${first?.replace(/\.mdx$/v, "")}`;
});

const emailTemplates = Object.entries(templateTokens);
const getFreePort = async () => {
  const probe = createServer().listen(0);
  await once(probe, "listening");
  const {port} = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  return port;
};

let server: Awaited<ReturnType<typeof preview>>;

beforeAll(async () => {
  server = await preview({
    root: fileURLToPath(root),
    logLevel: "error",
    server: {port: await getFreePort()},
  });
});

afterAll(async () => {
  await server.stop();
});

describe("routes", () => {
  it.each([...staticRoutes, ...collectionRoutes])(
    "%s returns 200",
    async (route) => {
      const response = await fetch(`http://localhost:${server.port}${route}`);
      expect(response.status).toBe(200);
    },
  );

  it("returns 400 for /newsletter/confirm without a token", async () => {
    const response = await fetch(
      `http://localhost:${server.port}/newsletter/confirm`,
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 for /newsletter/unsubscribe without a token", async () => {
    const response = await fetch(
      `http://localhost:${server.port}/newsletter/unsubscribe`,
    );
    expect(response.status).toBe(400);
  });
});

describe("one-click unsubscribe", () => {
  // Shaped like the request a mail provider sends (RFC 8058, section 3.2)
  const postOneClick = async () =>
    fetch(`http://localhost:${server.port}/newsletter/unsubscribe`, {
      method: "POST",
      headers: {"Content-Type": "application/x-www-form-urlencoded"},
      body: "List-Unsubscribe=One-Click",
    });

  // A 404 rather than a 403 also shows Astro's cross-site form check lets
  // server-to-server POSTs through
  it("returns 404 without a token", async () => {
    const response = await postOneClick();
    expect(response.status).toBe(404);
  });

  it("does not send an HTML page without a token", async () => {
    const response = await postOneClick();
    expect(response.headers.get("Content-Type") ?? "").not.toContain(
      "text/html",
    );
  });
});

describe("email templates", () => {
  it.each(emailTemplates)(
    "/emails/%s/ is not publicly visible",
    async (template) => {
      const response = await fetch(
        `http://localhost:${server.port}/emails/${template}/`,
      );
      expect(response.status).toBe(404);
    },
  );

  it.each(emailTemplates)(
    "/emails/%s/ builds with exactly its declared tokens",
    (template, tokens) => {
      const html = readFileSync(
        new URL(`dist/client/emails/${template}/index.html`, root),
        "utf8",
      );
      const foundTokens = new Set(
        html.matchAll(/%%(?<key>\w+)%%/gv).map((match) => match.groups?.key),
      );

      expect(foundTokens).toEqual(new Set(tokens));
    },
  );
});
