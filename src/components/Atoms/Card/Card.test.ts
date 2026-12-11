import {experimental_AstroContainer as AstroContainer} from "astro/container";
import Card from "./Card.astro";
import styles from "./Card.module.css";

describe("Card", () => {
  test("The card renders with the child content", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Card, {
      slots: {
        default: "This is the card content",
      },
    });
    expect(result).toContain("This is the card content");
  });

  test("The default badge renders with the correct styles applied", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Card, {
      slots: {
        default: "This is the card content",
      },
    });

    expect(result).toContain(styles.card);
    expect(result).toContain("--background:var(--cream)");
    expect(result).toContain("--shadow:var(--shadow-md)");
    expect(result).toContain("--radius:var(--radius-md)");
    expect(result).toContain("--border-color:var(--ink)");
  });

  test("Style props apply the correct classes", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Card, {
      props: {
        backgroundColor: "pink",
        shadowSize: "xs",
        borderRadius: "xl",
        borderColor: "cream",
      },
    });

    expect(result).toContain("--background:var(--pink)");
    expect(result).toContain("--shadow:var(--shadow-xs)");
    expect(result).toContain("--radius:var(--radius-xl)");
    expect(result).toContain("--border-color:var(--cream)");
  });

  test("The whole card is clickable when the clickable prop is set", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Card, {
      props: {
        clickable: true,
      },
      slots: {
        default: "This is the card content",
      },
    });

    expect(result).toContain(styles.clickable);
  });
});
