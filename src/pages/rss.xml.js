import rss from "@astrojs/rss";
import {getCollection} from "astro:content";

export async function GET(context) {
  const blogPosts = await getCollection("content");
  const feedItems = [...blogPosts];
  feedItems.sort((a, b) => new Date(b.data.date) - new Date(a.data.date));

  return rss({
    title: "Heather Weaver's Content & Newsletter",
    description: "The latest content and newsletter entries from Heather.",
    site: context.site,
    items: feedItems.map((post) => ({
      title: post.data.title,
      pubDate: new Date(post.data.date),
      link: `/content/${post.slug}/`,
      description: post.data.description,
    })),
  });
}
