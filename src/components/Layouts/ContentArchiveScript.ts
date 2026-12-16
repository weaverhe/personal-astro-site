/**
 * Keeps the scroll position when a link with `data-keep-scroll` is clicked.
 * Astro's ClientRouter otherwise scrolls every new page to the top.
 *
 * Links with `data-keep-scroll="desktop"` jump to the filters on small screens
 * instead.
 */
export const keepScrollOnNavigation = () => {
  // Matches the two-column breakpoint in ContentArchive.module.css
  const desktopQuery = globalThis.matchMedia("(width >= 1000px)");

  document.addEventListener("astro:before-swap", (event) => {
    const link = event.sourceElement;
    if (!link?.hasAttribute("data-keep-scroll")) {
      return;
    }

    const {scrollX, scrollY} = globalThis;
    const shouldJumpToFilters =
      link.matches('[data-keep-scroll="desktop"]') && !desktopQuery.matches;

    // The router has already scrolled to the top by the time after-swap fires
    document.addEventListener(
      "astro:after-swap",
      () => {
        if (shouldJumpToFilters) {
          document
            .querySelector("#content-filters")
            ?.scrollIntoView({behavior: "instant"});
          return;
        }

        globalThis.scrollTo({
          left: scrollX,
          top: scrollY,
          behavior: "instant",
        });
      },
      {once: true},
    );
  });
};
