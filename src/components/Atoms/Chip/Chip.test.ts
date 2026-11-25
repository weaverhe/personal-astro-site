import {experimental_AstroContainer as AstroContainer} from "astro/container";
import Chip from "./Chip.astro";
import styles from "./Chip.module.css";

describe("Chip Component", () => {
  test("Renders a Chip", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Chip, {
      props: {
        label: "Basic Chip",
      },
    });

    expect(result).toContain("<span");
    expect(result).toContain(styles.chip);
  });

  test("Renders as the correct element", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Chip, {
      props: {
        label: "Basic Chip",
        as: "a",
      },
    });

    expect(result).toContain("<a");
  });

  test("Contains the label text", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Chip, {
      props: {
        label: "Chip Label",
      },
    });

    expect(result).toContain("Chip Label");
  });

  test("Applies style props", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Chip, {
      props: {
        label: "Styled Chip",
        backgroundColor: "pink",
        borderStyle: "dotted",
        shape: "circle",
      },
    });

    expect(result).toContain("--background-color:var(--pink)");
    expect(result).toContain(styles.dotted);
    expect(result).toContain(styles.circle);
  });

  test("Applies the dark styles only to dark backgrounds", async () => {
    const container = await AstroContainer.create();
    const dark = await container.renderToString(Chip, {
      props: {label: "Dark Chip", backgroundColor: "ink"},
    });
    const light = await container.renderToString(Chip, {
      props: {label: "Light Chip", backgroundColor: "peach"},
    });

    expect(dark).toContain(styles.dark);
    expect(light).not.toContain(styles.dark);
  });

  test("Displays a colored dot", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Chip, {
      props: {
        label: "Dot Chip",
        dotColor: "salmon",
      },
    });

    expect(result).toContain(styles.dot);
    expect(result).toContain("--dot-color:var(--salmon)");
  });

  test("Displays a count", async () => {
    const container = await AstroContainer.create();
    const result = await container.renderToString(Chip, {
      props: {
        label: "Count Chip",
        count: 5,
      },
    });

    expect(result).toContain(styles.count);
    expect(result).toContain("5");
  });
});
