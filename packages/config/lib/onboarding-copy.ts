import { z } from "zod";
import { safeTextSchema } from "./content-copy.ts";

const label = safeTextSchema(120);
const message = safeTextSchema(400);
export const onboardingCopySchema = z.strictObject({
  firstPlanHeading: label,
  choosePlanHeading: label,
  intervalLabel: label,
  checkoutLabel: label,
  changedTermsHeading: label,
  previousTermsLabel: label,
  currentTermsLabel: label,
  acceptTermsLabel: label,
  createLabel: label,
  continueTemplateLabel: label,
  continueBriefLabel: label,
  expiredMessage: message,
  planUnavailableMessage: message,
  intervalUnavailableMessage: message,
  templateUnavailableMessage: message,
  exampleUnavailableMessage: message,
  choicesErrorMessage: message,
});
export const onboardingCopyOverridesSchema = onboardingCopySchema.partial();
export type OnboardingCopy = z.infer<typeof onboardingCopySchema>;
export const defaultOnboardingCopy: OnboardingCopy = {
  firstPlanHeading: "Choose your first plan",
  choosePlanHeading: "Choose a plan",
  intervalLabel: "Billing interval",
  checkoutLabel: "Continue to checkout",
  changedTermsHeading: "Review the updated subscription terms",
  previousTermsLabel: "Previous terms",
  currentTermsLabel: "Current terms",
  acceptTermsLabel: "I accept the updated subscription terms",
  createLabel: "Create a deck",
  continueTemplateLabel: "Continue with this template",
  continueBriefLabel: "Continue your brief",
  expiredMessage: "Your remembered choices expired. Choose again to continue.",
  planUnavailableMessage: "Your chosen plan is unavailable. Choose another plan to continue.",
  intervalUnavailableMessage: "Your chosen billing interval is unavailable. Choose another interval to continue.",
  templateUnavailableMessage: "Your chosen template is unavailable. Choose another template to continue.",
  exampleUnavailableMessage: "Your chosen example is unavailable. Choose another example to continue.",
  choicesErrorMessage: "Your remembered choices could not be loaded. Retry before continuing.",
};
