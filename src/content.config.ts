import {defineCollection, reference} from "astro:content";
import {file, glob} from "astro/loaders";
import {z} from "astro/zod";
import {POST_TYPES} from "./constants/content.ts";

const topics = defineCollection({
  loader: file("./src/collections/topics.yaml"),
  schema: z.object({
    id: z.string(),
    label: z.string(),
  }),
});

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
      type: z.enum(POST_TYPES),
      topics: z.array(reference("topics")).min(1),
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

export const collections = {content, workbench, topics};
