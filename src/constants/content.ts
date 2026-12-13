import type {CollectionEntry} from "astro:content";
import type {PaletteColor} from "./colors.ts";

export type PostType = CollectionEntry<"content">["data"]["type"];

export const postTypeColors: Record<PostType, PaletteColor> = {
  tutorial: "pink",
  article: "apricot",
  talk: "lilac",
  review: "salmon",
};
