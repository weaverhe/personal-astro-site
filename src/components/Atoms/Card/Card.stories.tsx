import Text from "../Text/Text.astro";
import Card from "./Card.astro";

const meta = {
  title: "Components/Atoms/Card",
  component: Card,
  tags: ["autodocs"],
};

export default meta;

export const Defaults = {
  args: {
    slots: {
      default: {
        component: Text,
        slots: {
          default: "Default card content looks like this.",
        },
      },
    },
  },
};
