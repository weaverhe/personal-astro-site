import type {PaletteColor} from "./colors.ts";

export const POST_TYPES = ["article", "review", "talk", "tutorial"] as const;

export type PostType = (typeof POST_TYPES)[number];

export const POSTS_PER_PAGE = 8;

export const postTypeColors: Record<PostType, PaletteColor> = {
  tutorial: "pink",
  article: "apricot",
  talk: "lilac",
  review: "salmon",
};
