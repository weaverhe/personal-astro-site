import type {PaletteColor} from "./colors.ts";

export const POST_TYPES = ["tutorial", "article", "talk", "review"] as const;

export type PostType = (typeof POST_TYPES)[number];

export const postTypeColors: Record<PostType, PaletteColor> = {
  tutorial: "pink",
  article: "apricot",
  talk: "lilac",
  review: "salmon",
};
