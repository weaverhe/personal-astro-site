import {defineCollection} from "astro:content";
import {glob} from "astro/loaders";
import {z} from "astro/zod";

const content = defineCollection({
  loader: glob({
    base: "./src/collections/content",
    pattern: "**/*.mdx",
  }),
  schema: ({image}) =>
    z.object({
      title: z.string(),
      description: z.string(),
      date: z.iso.date().transform((s) => new Date(s)),
      type: z.enum(["tutorial", "article", "talk", "review"]),
      topics: z.array(z.string()).min(1),
      thumbnail: image().optional(),
      externalUrl: z.url().optional(),
      externalSiteName: z.string().optional(),
    }),
});

const workbench = defineCollection({
  loader: glob({
    base: "./src/collections/workbench",
    pattern: "**/*.mdx",
  }),
  schema: z.object({
    title: z.string(),
  }),
});

export const collections = {content, workbench};
