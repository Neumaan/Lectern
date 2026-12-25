import { expect, test } from "vitest";
import { presignObjectUrl } from "../../index.ts";

// Worked example "Query string request authentication" from the Amazon S3 Signature Version 4 reference.
const exampleCredentials = {
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
};

test("presigns a GET that matches the published Signature Version 4 example", () => {
  const signed = new URL(
    presignObjectUrl({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      region: "us-east-1",
      credentials: exampleCredentials,
      nowMs: Date.UTC(2013, 4, 24),
      expiresInSeconds: 86_400,
    }),
  );
  expect(signed.searchParams.get("X-Amz-Credential")).toBe(
    "AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request",
  );
  expect(signed.searchParams.get("X-Amz-Date")).toBe("20130524T000000Z");
  expect(signed.searchParams.get("X-Amz-Expires")).toBe("86400");
  expect(signed.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
  expect(signed.searchParams.get("X-Amz-Signature")).toBe(
    "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
  );
});

test("binds the signature to the method, so a signed read cannot be replayed as a write", () => {
  const base = {
    url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
    region: "us-east-1",
    credentials: exampleCredentials,
    nowMs: Date.UTC(2013, 4, 24),
    expiresInSeconds: 86_400,
  };
  const read = new URL(presignObjectUrl({ ...base, method: "GET" })).searchParams.get("X-Amz-Signature");
  const write = new URL(presignObjectUrl({ ...base, method: "PUT" })).searchParams.get("X-Amz-Signature");
  expect(write).not.toBe(read);
  expect(write).toMatch(/^[0-9a-f]{64}$/u);
});
