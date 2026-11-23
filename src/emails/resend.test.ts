import {sendEmail} from "./resend.ts";

type SendPayload = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
};

type SendResult = {
  data: {id: string} | undefined;
  error: {name: string; message: string} | undefined;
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
    vi.spyOn(console, "error").mockImplementation(() => undefined);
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

  test("returns success with the Resend response data", async () => {
    const result = await sendEmail(message);

    expect(result).toEqual({status: "success", data: {id: "email-id"}});
  });

  test("returns an error result when Resend responds with an error", async () => {
    const error = {name: "validation_error", message: "Invalid `to` field"};
    send.mockResolvedValue({data: undefined, error});

    const result = await sendEmail(message);

    expect(result).toEqual({status: "error", error});
  });

  test("returns an error result instead of throwing when Resend throws", async () => {
    const error = new Error("Network failure");
    send.mockRejectedValue(error);

    const result = await sendEmail(message);

    expect(result).toEqual({status: "error", error});
  });
});
