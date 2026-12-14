import type {CollectionEntry} from "astro:content";
import {getContentLink} from "./content.ts";

const createEntry = (
  data: Partial<CollectionEntry<"content">["data"]> = {},
  id = "my-post",
) =>
  ({
    id,
    collection: "content",
    data: {
      title: "My Post",
      description: "A post",
      date: new Date("2024-01-01"),
      type: "article",
      topics: ["apis"],
      ...data,
    },
  }) as unknown as CollectionEntry<"content">;

describe("getContentLink", () => {
  describe("internal content", () => {
    test("links to the local content page using the entry id", () => {
      const link = getContentLink(createEntry({}, "how-to-design-apis"));

      expect(link).toEqual({
        href: "/content/how-to-design-apis",
        label: "Read more",
        external: false,
        arrow: "➙",
      });
    });

    test("ignores externalSiteName when there is no externalUrl", () => {
      const link = getContentLink(
        createEntry({externalSiteName: "Nordic APIs"}),
      );

      expect(link.href).toBe("/content/my-post");
      expect(link.label).toBe("Read more");
      expect(link.external).toBe(false);
    });
  });

  describe("external content", () => {
    test("links to the external URL using the provided site name", () => {
      const link = getContentLink(
        createEntry({
          externalUrl:
            "https://nordicapis.com/how-to-design-frictionless-apis/",
          externalSiteName: "Nordic APIs",
        }),
      );

      expect(link).toEqual({
        href: "https://nordicapis.com/how-to-design-frictionless-apis/",
        label: "Read more on Nordic APIs",
        external: true,
        arrow: "➚",
      });
    });

    test("falls back to the URL hostname when externalSiteName is omitted", () => {
      const link = getContentLink(
        createEntry({
          externalUrl: "https://dev.to/someone/some-post",
        }),
      );

      expect(link.label).toBe("Read more on dev.to");
    });

    test("keeps subdomains in the hostname fallback", () => {
      const link = getContentLink(
        createEntry({
          externalUrl: "https://blog.example.com/post?ref=rss#top",
        }),
      );

      expect(link.label).toBe("Read more on blog.example.com");
    });
  });
});
