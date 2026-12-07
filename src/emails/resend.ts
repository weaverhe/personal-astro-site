import {Resend} from "resend";
import {convert} from "html-to-text";
import {RESEND_API_KEY} from "astro:env/server";

export const sendEmail = async ({
  html,
  to,
  subject,
  unsubscribeUrl,
}: {
  html: string;
  to: string;
  subject: string;
  unsubscribeUrl?: string;
}) => {
  const resend = new Resend(RESEND_API_KEY);

  const textContent = convert(html, {
    selectors: [{selector: "[data-plaintext-skip]", format: "skip"}],
  });

  const headers: Record<string, string> = {};

  if (unsubscribeUrl !== undefined) {
    headers["List-Unsubscribe"] = `<${unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  const {data, error} = await resend.emails.send({
    from: "Heather <newsletter@hweaver.com>",
    to: [to],
    subject,
    html,
    text: textContent,
    headers,
  });

  if (error) {
    throw new Error(
      `Resend ${error.name} (${error.statusCode ?? "no status"}): ${error.message}`,
      {cause: error},
    );
  }

  return data;
};
