import {newsletter} from "./newsletter.ts";
import {requestNewToken} from "./request-new-token.ts";
import {confirmSubscription} from "./confirm-subscription.ts";
import {unsubscribe} from "./unsubscribe.ts";

export const server = {
  newsletter,
  requestNewToken,
  confirmSubscription,
  unsubscribe,
};
