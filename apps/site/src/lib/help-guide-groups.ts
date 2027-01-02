import { APP_ROUTES } from "@acme/config";

export const HELP_DOCS_COLLECTION = "docs";

export const helpGuideGroups = [{ id: "account-access", title: "Account access", guides: ["sign-in"] }] as const;

export function helpGuideRef(slug: string) {
  return {
    id: `help/${slug}`,
    href: `${APP_ROUTES.help}/${slug}`,
    missingMessage: `Missing Help guide: ${slug}`,
  };
}
