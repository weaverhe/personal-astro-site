export const getSiteOrigin = (requestUrl?: URL) =>
  requestUrl && import.meta.env.DEV ? requestUrl.origin : import.meta.env.SITE;
