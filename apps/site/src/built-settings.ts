import { loadPublicSiteEnv } from "./env.ts";

/** The settings the build renders into the pages. RuntimeHead applies the published settings after load. */
export const builtSettings = loadPublicSiteEnv();
