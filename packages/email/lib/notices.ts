import { formatCopy } from "@acme/config";
import { z } from "zod";

const key = z.string().min(1).max(200);
const count = z.int().nonnegative();
/** A date or price the caller already formatted for the customer's locale. */
const shown = z.string().trim().min(1).max(100);

/** Each notice with the values that fill its placeholders, as queued and as read back from the database. */
export const noticeMessageSchema = z.discriminatedUnion("notice", [
  z.strictObject({ key, notice: z.literal("lowCredits"), values: z.strictObject({ credits: count }) }),
  z.strictObject({
    key,
    notice: z.literal("packExpiring"),
    values: z.strictObject({ credits: count, expiryDate: shown }),
  }),
  z.strictObject({
    key,
    notice: z.literal("termsChanging"),
    values: z.strictObject({ renewalDate: shown, price: shown, monthlyCredits: count }),
  }),
  z.strictObject({ key, notice: z.literal("accessEnded"), values: z.strictObject({}) }),
]);

export type NoticeMessage = z.infer<typeof noticeMessageSchema>;

/** The published `billing.notices` settings. */
export type NoticeSettings = Readonly<
  Record<NoticeMessage["notice"], { readonly enabled: boolean; readonly subject: string; readonly body: string }>
>;

/**
 * Removes what a value could use to leave its place: line breaks, which would forge a header or a paragraph,
 * hidden and direction-changing characters, and the braces of Brevo's own template language.
 */
function plain(value: string | number) {
  return String(value).replace(/[\p{C}\p{Zl}\p{Zp}{}]+/gu, " ");
}

const htmlEntities: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function toHtml(text: string) {
  const escaped = text.replace(/[&<>"']/gu, (character) => htmlEntities[character] ?? "");
  const paragraphs = escaped.split(/\n{2,}/u).map((paragraph) => `<p>${paragraph.replaceAll("\n", "<br>")}</p>`);
  return `<!DOCTYPE html><html><body>${paragraphs.join("")}</body></html>`;
}

/** Fills the notice's wording. Throws when the wording has a placeholder the notice has no value for. */
export function renderNotice({ notice, values }: NoticeMessage, notices: NoticeSettings) {
  const shownValues = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, plain(value)]));
  const { subject, body } = notices[notice];
  const textContent = formatCopy(body.replaceAll("\r\n", "\n"), shownValues);
  return { subject: formatCopy(subject, shownValues), textContent, htmlContent: toHtml(textContent) };
}
