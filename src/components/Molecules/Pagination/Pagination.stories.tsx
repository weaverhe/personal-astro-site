import Pagination from "./Pagination.astro";
import {createPage} from "./Pagination.fixtures.ts";

const meta = {
  title: "Components/Molecules/Pagination",
  component: Pagination,
  tags: ["autodocs"],
};

export default meta;

export const FirstPage = {
  args: {
    page: createPage(1, 5),
  },
};

export const MiddlePage = {
  args: {
    page: createPage(3, 5),
  },
};

export const LastPage = {
  args: {
    page: createPage(5, 5),
  },
};

export const ManyPages = {
  render: () => [
    "<div class='container-450-w'>",
    {
      component: Pagination,
      props: {
        page: createPage(6, 15),
      },
    },
    "</div>",
  ],
};
