import { expect, test } from "vitest";
import { accessEnded, setupEmail } from "./email-fixture.ts";

test("fills the published wording of every notice as text and simple HTML", async () => {
  const { brevo, deliver, queue } = await setupEmail();
  await queue({ key: "1", notice: "lowCredits", values: { credits: 60 } });
  await queue({ key: "2", notice: "packExpiring", values: { credits: 40, expiryDate: "January 24, 2027" } });
  const terms = { renewalDate: "February 1, 2027", price: "$12.00", monthlyCredits: 300 };
  await queue({ key: "3", notice: "termsChanging", values: terms });
  await queue(accessEnded("4"));
  await deliver();
  expect(brevo.outbox.map(({ subject, textContent }) => [subject, textContent])).toEqual([
    ["Your credits are running low", "You have 60 credits left. Check your balance in billing."],
    ["Your credit pack expires soon", "You have 40 credits that expire on January 24, 2027."],
    [
      "Your subscription terms are changing",
      "On February 1, 2027, your plan renews at $12.00 with 300 credits per month.",
    ],
    ["Your paid access has ended", "You can resubscribe from billing to regain paid access."],
  ]);
  expect(brevo.outbox[3]?.htmlContent).toBe(
    "<!DOCTYPE html><html><body><p>You can resubscribe from billing to regain paid access.</p></body></html>",
  );
}, 30_000);

test("keeps the paragraphs of the wording and escapes it in HTML only", async () => {
  const { brevo, deliver, notices, queue } = await setupEmail();
  notices.accessEnded.body = 'Terms & conditions\r\napply.\n\n"Billing" isn\'t gone.';
  await queue(accessEnded());
  await deliver();
  expect(brevo.outbox[0]?.textContent).toBe('Terms & conditions\napply.\n\n"Billing" isn\'t gone.');
  expect(brevo.outbox[0]?.htmlContent).toContain(
    "<p>Terms &amp; conditions<br>apply.</p><p>&quot;Billing&quot; isn&#39;t gone.</p>",
  );
}, 30_000);

test("a hostile value stays plain text in the subject, the text and the HTML", async () => {
  const { brevo, deliver, notices, queue } = await setupEmail();
  notices.termsChanging.subject = "Now {price}";
  notices.termsChanging.body = "Price: {price}";
  const price = "<img src=x>\r\nBcc: all@example.test\u2028\u202E{{contact.EMAIL}}{monthlyCredits}";
  await queue({ key: "1", notice: "termsChanging", values: { renewalDate: "now", price, monthlyCredits: 1 } });
  await deliver();
  const shown = "<img src=x> Bcc: all@example.test contact.EMAIL monthlyCredits ";
  expect(brevo.outbox[0]).toMatchObject({ subject: `Now ${shown}`, textContent: `Price: ${shown}` });
  expect(brevo.outbox[0]?.htmlContent).toContain(
    "<p>Price: &lt;img src=x&gt; Bcc: all@example.test contact.EMAIL monthlyCredits </p>",
  );
}, 30_000);

test("holds a message whose wording has an unknown placeholder until the wording is fixed", async () => {
  const { advance, brevo, deliver, logs, notices, queue } = await setupEmail();
  notices.accessEnded.body = "Your {plan} plan ended.";
  await queue(accessEnded());
  expect(await deliver()).toEqual(new Date("2027-01-10T09:01:00.000Z"));
  expect(brevo.mailbox.attempts).toBe(0);
  expect(logs.join("")).toContain('"outcome":"unrenderable","status":"pending"');
  notices.accessEnded.body = "Your plan ended.";
  advance(60_000);
  await deliver();
  expect(brevo.outbox.map(({ textContent }) => textContent)).toEqual(["Your plan ended."]);
}, 30_000);
