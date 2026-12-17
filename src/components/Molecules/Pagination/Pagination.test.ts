import {experimental_AstroContainer as AstroContainer} from "astro/container";
import {JSDOM} from "jsdom";
import Pagination from "./Pagination.astro";
import {createPage} from "./Pagination.fixtures.ts";

const renderPagination = async (
  page: ReturnType<typeof createPage>,
  props = {},
) => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(Pagination, {
    props: {page, ...props},
  });
  const fragment = JSDOM.fragment(html);

  return {
    nav: fragment.querySelector("nav"),
    links: [...fragment.querySelectorAll("a")],
  };
};

const getLabelsAndHrefs = (links: Element[]) =>
  links.map((link) => [
    link.getAttribute("aria-label"),
    link.getAttribute("href"),
  ]);

describe("Pagination Component", () => {
  test("Renders nothing when there is only one page", async () => {
    const {nav, links} = await renderPagination(createPage(1, 1));

    expect(nav).toBeNull();
    expect(links).toHaveLength(0);
  });

  describe("Links", () => {
    test("Leaves out the previous link on the first page", async () => {
      const {links} = await renderPagination(createPage(1, 3));

      expect(getLabelsAndHrefs(links)).toEqual([
        ["Page 1", "/content"],
        ["Page 2", "/content/2"],
        ["Page 3", "/content/3"],
        ["Next page", "/content/2"],
      ]);
    });

    test("Shows both the previous and next links on a middle page", async () => {
      const {links} = await renderPagination(createPage(2, 3));

      expect(getLabelsAndHrefs(links)).toEqual([
        ["Previous page", "/content"],
        ["Page 1", "/content"],
        ["Page 2", "/content/2"],
        ["Page 3", "/content/3"],
        ["Next page", "/content/3"],
      ]);
    });

    test("Leaves out the next link on the last page", async () => {
      const {links} = await renderPagination(createPage(3, 3));

      expect(getLabelsAndHrefs(links)).toEqual([
        ["Previous page", "/content/2"],
        ["Page 1", "/content"],
        ["Page 2", "/content/2"],
        ["Page 3", "/content/3"],
      ]);
    });

    test("Keeps links inside a nested archive", async () => {
      const {links} = await renderPagination(
        createPage(2, 2, "/content/topic/css"),
      );

      expect(getLabelsAndHrefs(links)).toEqual([
        ["Previous page", "/content/topic/css"],
        ["Page 1", "/content/topic/css"],
        ["Page 2", "/content/topic/css/2"],
      ]);
    });

    test("Adds the scroll target to every link", async () => {
      const {links} = await renderPagination(createPage(2, 3), {
        scrollTarget: "filters",
      });

      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        "/content#filters",
        "/content#filters",
        "/content/2#filters",
        "/content/3#filters",
        "/content/3#filters",
      ]);
    });
  });

  describe("Accessibility", () => {
    test.each([1, 2, 3])(
      "Marks only page %i as current when on it",
      async (currentPage) => {
        const {links} = await renderPagination(createPage(currentPage, 3));
        const current = links.filter((link) =>
          link.hasAttribute("aria-current"),
        );

        expect(current).toHaveLength(1);
        expect(current[0]?.getAttribute("aria-label")).toBe(
          `Page ${currentPage}`,
        );
        expect(current[0]?.getAttribute("aria-current")).toBe("page");
      },
    );

    test("Labels the nav", async () => {
      const {nav} = await renderPagination(createPage(1, 3));

      expect(nav?.getAttribute("aria-label")).toBe("Pagination");
    });

    test("Accepts a custom nav label", async () => {
      const {nav} = await renderPagination(createPage(1, 3), {
        "aria-label": "Workbench pages",
      });

      expect(nav?.getAttribute("aria-label")).toBe("Workbench pages");
    });
  });

  test("Passes the class and other attributes to the nav", async () => {
    const {nav} = await renderPagination(createPage(1, 3), {
      class: "custom-class",
      id: "pages",
    });

    expect(nav?.classList.contains("custom-class")).toBe(true);
    expect(nav?.id).toBe("pages");
  });
});
