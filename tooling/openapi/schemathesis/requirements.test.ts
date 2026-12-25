import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

test("the Schemathesis source pins only the approved release", () => {
  expect(read("requirements.in")).toBe("schemathesis==4.36.5\n");
});

test("the Linux lock pins every package by hash, with no source builds", () => {
  const lock = read("requirements.txt");
  expect(lock).toContain(
    "#    uv pip compile tooling/openapi/schemathesis/requirements.in --python-version 3.12 " +
      "--python-platform x86_64-manylinux_2_28 --generate-hashes --no-build " +
      "-o tooling/openapi/schemathesis/requirements.txt\n",
  );
  expect(lock).toContain(
    "schemathesis==4.36.5 \\\n    --hash=sha256:57c2b41fdfdebe61c429866a856a1314d89de74f8b0f0b9b4d09d8cebfce1032 \\\n",
  );
  const entries = lock.split(/\n(?=[a-z])/u).filter((entry) => /^[a-z]/u.test(entry));
  expect(entries).toHaveLength(28);
  for (const entry of entries) {
    expect(entry).toMatch(/^[a-z0-9._-]+==[0-9][^\s;]* \\\n {4}--hash=sha256:[0-9a-f]{64}/u);
  }
  expect(lock).not.toMatch(/^(?:-e |--index-url|--extra-index-url|--find-links|-f )|git\+|https?:\/\//mu);
});
