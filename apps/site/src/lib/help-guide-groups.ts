import { APP_ROUTES } from "@acme/config";

export const HELP_DOCS_COLLECTION = "docs";

export const helpGuideGroups = [
  { id: "account-access", title: "Account access", guides: ["sign-in"] },
  { id: "plans-and-credits", title: "Plans & credits", guides: ["plans", "credits"] },
  { id: "billing-and-cancellation", title: "Billing & cancellation", guides: ["payments", "cancelling"] },
] as const;

export function helpGuideRef(slug: string) {
  return {
    id: `help/${slug}`,
    href: `${APP_ROUTES.help}/${slug}`,
    missingMessage: `Missing Help guide: ${slug}`,
  };
}
