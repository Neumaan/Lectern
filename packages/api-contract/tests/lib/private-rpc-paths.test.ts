import { expect, test } from "vitest";
import { isPrivateRpcPath, isPrivateRpcWritePath } from "../../index.ts";

test("recognises the private RPC prefix and the procedures under it", () => {
  expect([
    isPrivateRpcPath("/private/rpc"),
    isPrivateRpcPath("/private/rpc/account/preferences/get"),
    isPrivateRpcPath("/private/rpcs"),
    isPrivateRpcPath("/private/session"),
  ]).toEqual([true, true, false, false]);
});

test("counts every procedure as a write unless it is a known read", () => {
  expect([
    isPrivateRpcWritePath("/private/rpc/account/preferences/update"),
    isPrivateRpcWritePath("/private/rpc/account/profile/email/change"),
    isPrivateRpcWritePath("/private/rpc/account/methods/link"),
  ]).toEqual([true, true, true]);
  expect([
    isPrivateRpcWritePath("/private/rpc/account/preferences/get"),
    isPrivateRpcWritePath("/private/rpc/account/profile/get"),
    isPrivateRpcWritePath("/private/session"),
  ]).toEqual([false, false, false]);
});
