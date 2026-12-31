import { loadPublicSiteEnv } from "./env.ts";

/** The settings the build renders into the pages. RuntimeHead applies the published settings after load. */
export const builtSettings = {
  ...loadPublicSiteEnv(),
  workspaceEntryCopy: {
    signInLabel: "Sign in",
    getStartedLabel: "Get started",
    helpSignedOutBody: "Select Sign in below to open your workspace. To create an account, select Get started.",
  },
};
