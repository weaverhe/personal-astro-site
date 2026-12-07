import {sendEmail} from "./resend.ts";

type SendPayload = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
};

type SendResult = {
  data: {id: string} | undefined;
  error:
    | {
        name: string;
        message: string;
        // eslint-disable-next-line @typescript-eslint/no-restricted-types -- Matches Resend's ErrorResponse type
        statusCode: number | null;
      }
    | undefined;
};

const {send, resendConstructor} = vi.hoisted(() => ({
  send: vi.fn<(payload: SendPayload) => Promise<SendResult>>(),
  resendConstructor: vi.fn<(key: string) => void>(),
}));

vi.mock("resend", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the resend export name
  Resend: vi.fn(function (this: {emails: {send: typeof send}}, key: string) {
    resendConstructor(key);
    this.emails = {send};
  }),
}));

vi.mock("astro:env/server", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Matches the astro:env variable name
  RESEND_API_KEY: "re_test_key",
}));

const message = {
  to: "reader@example.com",
  subject: "Confirm your subscription",
  html: "<div data-plaintext-skip>Inbox preview text</div><p>Hi Reader</p>",
};

const getSentPayload = () => {
  const payload = send.mock.lastCall?.[0];
  if (payload === undefined) {
    throw new Error("Expected resend.emails.send to have been called");
  }

  return payload;
};

describe("sendEmail", () => {
  beforeEach(() => {
    send.mockResolvedValue({data: {id: "email-id"}, error: undefined});
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  test("creates the Resend client with RESEND_API_KEY", async () => {
    await sendEmail(message);

    expect(resendConstructor).toHaveBeenCalledWith("re_test_key");
  });

  test("sends from the newsletter address to a single recipient", async () => {
    await sendEmail(message);

    expect(send).toHaveBeenCalledOnce();
    expect(getSentPayload()).toMatchObject({
      from: "Heather <newsletter@hweaver.com>",
      to: ["reader@example.com"],
      subject: "Confirm your subscription",
      html: message.html,
    });
  });

  test("generates plain text that skips [data-plaintext-skip] content", async () => {
    await sendEmail(message);

    const {text} = getSentPayload();
    expect(text).toContain("Hi Reader");
    expect(text).not.toContain("Inbox preview text");
  });

  test("returns the Resend response data", async () => {
    const result = await sendEmail(message);

    expect(result).toEqual({id: "email-id"});
  });

  test("throws a descriptive error when Resend responds with an error", async () => {
    const error = {
      name: "validation_error",
      message: "Invalid `to` field",
      statusCode: 422,
    };
    send.mockResolvedValue({data: undefined, error});

    await expect(sendEmail(message)).rejects.toThrow(
      "Resend validation_error (422): Invalid `to` field",
    );
  });

  test("attaches the Resend error as the thrown error's cause", async () => {
    const error = {
      name: "validation_error",
      message: "Invalid `to` field",
      statusCode: 422,
    };
    send.mockResolvedValue({data: undefined, error});

    await expect(sendEmail(message)).rejects.toMatchObject({cause: error});
  });

  test("reports 'no status' when the Resend error has no status code", async () => {
    send.mockResolvedValue({
      data: undefined,
      error: {
        name: "application_error",
        message: "Unable to fetch data",
        statusCode: null,
      },
    });

    await expect(sendEmail(message)).rejects.toThrow(
      "Resend application_error (no status): Unable to fetch data",
    );
  });

  test("lets errors thrown by the Resend client propagate", async () => {
    const error = new Error("Network failure");
    send.mockRejectedValue(error);

    await expect(sendEmail(message)).rejects.toBe(error);
  });

  describe("unsubscribe headers", () => {
    const unsubscribeUrl =
      "https://www.hweaver.com/newsletter/unsubscribe?token=unsub-token";

    // RFC 8058, section 3.1 and RFC 2369, section 2
    test("adds a List-Unsubscribe header with the URL in angle brackets", async () => {
      await sendEmail({...message, unsubscribeUrl});

      expect(getSentPayload().headers?.["List-Unsubscribe"]).toBe(
        `<${unsubscribeUrl}>`,
      );
    });

    test("marks the unsubscribe URL as one-click", async () => {
      await sendEmail({...message, unsubscribeUrl});

      expect(getSentPayload().headers?.["List-Unsubscribe-Post"]).toBe(
        "List-Unsubscribe=One-Click",
      );
    });

    // Confirmation emails go to people who haven't subscribed yet
    test("adds no unsubscribe headers when there is no unsubscribe URL", async () => {
      await sendEmail(message);

      const headers = getSentPayload().headers ?? {};
      expect(headers).not.toHaveProperty("List-Unsubscribe");
      expect(headers).not.toHaveProperty("List-Unsubscribe-Post");
    });
  });
});
