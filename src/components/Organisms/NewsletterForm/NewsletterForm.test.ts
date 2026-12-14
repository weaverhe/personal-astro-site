import {experimental_AstroContainer as AstroContainer} from "astro/container";
import {JSDOM} from "jsdom";
import cardStyles from "../../Atoms/Card/Card.module.css";
import NewsletterForm from "./NewsletterForm.astro";
import styles from "./NewsletterForm.module.css";

// Render the NewsletterForm component and query each part for testing
async function renderNewsletterForm(props = {}) {
  const container = await AstroContainer.create();
  const html = await container.renderToString(NewsletterForm, {props});
  const fragment = JSDOM.fragment(html);

  return {
    card: fragment.querySelector<HTMLElement>(`.${cardStyles.card}`),
    headline: fragment.querySelector("h2"),
    subhead: fragment.querySelector(`.${styles.subhead}`),
    actionForm: fragment.querySelector<HTMLElement>("action-form"),
    form: fragment.querySelector("form"),
    nameInput: fragment.querySelector<HTMLInputElement>("#newsletter-name"),
    emailInput: fragment.querySelector<HTMLInputElement>("#newsletter-email"),
    submitButton: fragment.querySelector("button"),
  };
}

describe("NewsletterForm Component", () => {
  test("Renders the default headline and subhead", async () => {
    const {headline, subhead} = await renderNewsletterForm();

    expect(headline?.textContent?.trim()).toBe("Twice-monthly newsletter");
    expect(subhead?.textContent?.trim()).toBe(
      "Links I liked, tools I'm using, and new writing when there is some.",
    );
  });

  test("Replaces the headline and subhead when provided", async () => {
    const {headline, subhead} = await renderNewsletterForm({
      headline: "There's been an issue, please resubscribe",
      subhead: "Missing email or token",
    });

    expect(headline?.textContent?.trim()).toBe(
      "There's been an issue, please resubscribe",
    );
    expect(subhead?.textContent?.trim()).toBe("Missing email or token");
  });

  // The action name and Turnstile token are the contract with src/actions/newsletter.ts
  test("Submits to the newsletter action with Turnstile on", async () => {
    const {actionForm} = await renderNewsletterForm();

    expect(actionForm?.dataset.actionName).toBe("newsletter");
    expect(actionForm?.dataset.turnstile).toBe("true");
    expect(actionForm?.dataset.successMessage).toBe("Thanks for subscribing!");
  });

  // Field names must match the keys in the newsletter action's input schema
  test("Renders required name and email fields inside the form", async () => {
    const {form, nameInput, emailInput} = await renderNewsletterForm();

    expect(form?.contains(nameInput)).toBe(true);
    expect(nameInput?.name).toBe("name");
    expect(nameInput?.required).toBe(true);

    expect(form?.contains(emailInput)).toBe(true);
    expect(emailInput?.name).toBe("email");
    expect(emailInput?.type).toBe("email");
    expect(emailInput?.required).toBe(true);
  });

  test("Renders a submit button inside the form", async () => {
    const {form, submitButton} = await renderNewsletterForm();

    expect(form?.contains(submitButton)).toBe(true);
    expect(submitButton?.getAttribute("type")).toBe("submit");
    expect(submitButton?.textContent?.trim()).toBe("Subscribe");
  });

  test("Passes the class and extra attributes through to the card", async () => {
    const {card} = await renderNewsletterForm({
      class: "custom-class",
      id: "newsletter",
    });

    expect(card?.classList.contains(styles.newsletterForm)).toBe(true);
    expect(card?.classList.contains("custom-class")).toBe(true);
    expect(card?.id).toBe("newsletter");
  });

  test("Applies the stacked class when stacked is true", async () => {
    const {card} = await renderNewsletterForm({
      stacked: true,
    });

    expect(card?.classList.contains(styles.stacked)).toBe(true);
  });
});
