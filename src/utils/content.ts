import type {CollectionEntry} from "astro:content";

export const getContentLink = (contentItem: CollectionEntry<"content">) => {
  if (contentItem.data.externalUrl !== undefined) {
    const siteName =
      contentItem.data.externalSiteName ??
      new URL(contentItem.data.externalUrl).hostname;

    return {
      href: contentItem.data.externalUrl,
      label: `Read more on ${siteName}`,
      external: true,
      arrow: "➚",
    };
  }

  return {
    href: `/content/${contentItem.id}`,
    label: `Read more`,
    external: false,
    arrow: "➙",
  };
};
