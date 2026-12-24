const { appOrigin } = require("./ui-routes.ts");
const { approvedClerkToken } = require("../tests/fakes/clerk.ts");

/**
 * @param {{setCookie(cookie: {name: string, value: string, domain: string, path: string, httpOnly: boolean, sameSite: "Lax"}): Promise<void>}} browser
 * @param {{url: string}} context
 */
module.exports = async (browser, { url }) => {
  const origin = appOrigin("web");
  if (new URL(url).origin !== origin) return;
  await browser.setCookie({
    name: "lectern_session",
    value: approvedClerkToken,
    domain: new URL(origin).hostname,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });
};
