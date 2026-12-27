// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Attachment, Message, MessageScroller, Trace } from "../../index.ts";
import { markedLabels, publishedLocalization, renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("names attachments, messages and the message log with the published labels", () => {
  renderWithUiKit(
    <MessageScroller autoScroll={false}>
      <Message sender="Asha">Draft ready.</Message>
      <Attachment name="brief.pdf" onRemove={() => undefined} />
    </MessageScroller>,
    { labels: markedLabels },
  );
  const log = screen.getByRole("log", { name: "messages: Messages" });
  expect(screen.getByRole("article", { name: "messageFrom: Message from Asha" }).textContent).toContain(
    "Draft ready.",
  );
  expect(screen.getByRole("button", { name: "removeItem: Remove brief.pdf" }).tagName).toBe("BUTTON");
  Object.defineProperty(log, "scrollHeight", { value: 600, configurable: true });
  Object.defineProperty(log, "clientHeight", { value: 200, configurable: true });
  fireEvent.scroll(log);
  expect(screen.getByRole("button", { name: "jumpToLatest: Jump to latest" }).textContent).toBe(
    "jumpToLatest: Jump to latest",
  );
});

test("names the trace and its details with the published labels and formats durations in the locale", () => {
  renderWithUiKit(
    <Trace steps={[{ id: "1", label: "Render", status: "done", durationMs: 1250, details: "Two slides." }]} />,
    { labels: markedLabels, localization: publishedLocalization({ locale: "de-DE" }) },
  );
  const trace = screen.getByRole("list", { name: "trace: Trace" });
  expect(trace.querySelector("summary")?.textContent).toBe("details: Details");
  expect(trace.textContent).toContain("1.250 ms");
});

test("shows a message's time in the configured locale, date style, time style and time zone", () => {
  renderWithUiKit(
    <Message sender="Asha" timestamp={new Date("2026-12-27T09:05:00Z")}>
      Draft ready.
    </Message>,
    {
      localization: publishedLocalization({
        locale: "en-GB",
        timeZone: "Asia/Kolkata",
        dateStyle: "short",
        timeStyle: "short",
      }),
    },
  );
  const time = screen.getByRole("article").querySelector("time");
  expect(time?.textContent).toBe("27/12/2026, 14:35");
  expect(time?.getAttribute("datetime")).toBe("2026-12-27T09:05:00.000Z");
});
