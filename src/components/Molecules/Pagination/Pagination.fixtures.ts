import type {Page} from "astro";

/**
 * Builds the parts of Astro's `page` prop that Pagination uses, with the same
 * URLs `paginate()` creates for a `[...page].astro` route.
 */
export const createPage = (
  currentPage: number,
  lastPage: number,
  base = "/content",
): Pick<Page, "currentPage" | "lastPage" | "url"> => {
  const getUrl = (number: number) =>
    number === 1 ? base : `${base}/${number}`;
  const isFirst = currentPage === 1;
  const isLast = currentPage === lastPage;

  return {
    currentPage,
    lastPage,
    url: {
      current: getUrl(currentPage),
      prev: isFirst ? undefined : getUrl(currentPage - 1),
      next: isLast ? undefined : getUrl(currentPage + 1),
      first: isFirst ? undefined : getUrl(1),
      last: isLast ? undefined : getUrl(lastPage),
    },
  };
};
