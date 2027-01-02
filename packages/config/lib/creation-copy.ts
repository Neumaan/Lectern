import { z } from "zod";
import { safeTextSchema, templateTextSchema } from "./content-copy.ts";

const label = safeTextSchema(100);
const message = safeTextSchema(400);
export const creationCopySchema = z.strictObject({
  heading: label,
  briefLabel: label,
  briefDescription: message,
  examplesHeading: label,
  examples: z.array(z.strictObject({ label, brief: safeTextSchema(2_000) })).max(12),
  submitLabel: label,
  submitExplanation: message,
  credits: templateTextSchema(100, ["credits"]),
  saved: label,
  saving: label,
  unsaved: label,
  conflict: message,
  useSaved: label,
  keepMine: label,
  loadError: message,
  saveError: message,
  paidRequired: message,
  choosePlan: label,
  guidanceHeading: label,
  dismissGuidance: label,
  reopenGuidance: label,
  capabilities: z.strictObject({
    uploads: z.literal(false),
    links: z.literal(false),
    templates: z.literal(false),
    language: z.literal(false),
    preferences: z.literal(false),
  }),
});
export const creationCopyOverridesSchema = creationCopySchema.partial();
export type CreationCopy = z.infer<typeof creationCopySchema>;
export const defaultCreationCopy: CreationCopy = {
  heading: "Create a deck",
  briefLabel: "Your brief",
  briefDescription:
    "Describe your audience, the purpose of the presentation and what they should take away. Your unfinished brief follows your account across devices.",
  examplesHeading: "Start with an example brief",
  examples: [
    {
      label: "Introduce a product",
      brief:
        "Introduce our new product to prospective customers. Explain the problem it solves, show how it works and close with a clear next step.",
    },
    {
      label: "Share a quarterly review",
      brief:
        "Write a quarterly review for our team. Summarize progress against our goals, explain what we learned and outline our priorities for next quarter.",
    },
  ],
  submitLabel: "Create deck",
  submitExplanation: "Deck creation will be available in a later release. Writing a brief uses no credits.",
  credits: "{credits} credits available",
  saved: "Brief saved",
  saving: "Saving brief…",
  unsaved: "Changes waiting to save",
  conflict:
    "This brief changed in another tab or device. Your edits are still here. Choose which version to keep.",
  useSaved: "Use the saved brief",
  keepMine: "Save my version",
  loadError: "Your brief could not be loaded. Try again.",
  saveError: "Your brief could not be saved. Keep this page open and try again.",
  paidRequired: "Choose a paid plan to start a deck. Your existing work stays available in your workspace.",
  choosePlan: "Choose a plan",
  guidanceHeading: "A little guidance",
  dismissGuidance: "Dismiss guidance",
  reopenGuidance: "Show guidance",
  capabilities: { uploads: false, links: false, templates: false, language: false, preferences: false },
};

export function mergeCreationCopy(overrides?: z.infer<typeof creationCopyOverridesSchema>): CreationCopy {
  return creationCopySchema.parse({ ...defaultCreationCopy, ...overrides });
}
