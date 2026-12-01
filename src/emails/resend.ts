import {Resend} from "resend";
import {convert} from "html-to-text";
import {RESEND_API_KEY} from "astro:env/server";

export const sendEmail = async ({
  html,
  to,
  subject,
}: {
  html: string;
  to: string;
  subject: string;
}) => {
  const resend = new Resend(RESEND_API_KEY);

  const textContent = convert(html, {
    selectors: [{selector: "[data-plaintext-skip]", format: "skip"}],
  });

  const {data, error} = await resend.emails.send({
    from: "Heather <newsletter@hweaver.com>",
    to: [to],
    subject,
    html,
    text: textContent,
  });

  if (error) {
    throw new Error(
      `Resend ${error.name} (${error.statusCode ?? "no status"}): ${error.message}`,
      {cause: error},
    );
  }

  return data;
};
