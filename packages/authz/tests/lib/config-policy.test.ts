import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { canRepairConfigDelivery, evaluateConfigAccess, type ConfigActor } from "../../index.ts";

const userId = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000002");

function staff(permissions: ConfigActor["permissions"]): ConfigActor {
  return { kind: "staff", userId, tenantId, permissions };
}

test("evaluates history, publish, and rollback permissions separately", () => {
  const reviewer = staff(["config:history"]);
  expect(evaluateConfigAccess({ actor: reviewer, action: "history" })).toEqual({ allowed: true });
  expect(evaluateConfigAccess({ actor: reviewer, action: "publish" })).toEqual({
    allowed: false,
    reason: "PERMISSION_DENIED",
  });
  expect(evaluateConfigAccess({ actor: reviewer, action: "rollback" })).toEqual({
    allowed: false,
    reason: "PERMISSION_DENIED",
  });

  const publisher = staff(["config:publish"]);
  expect(evaluateConfigAccess({ actor: publisher, action: "publish" })).toEqual({ allowed: true });
  expect(evaluateConfigAccess({ actor: publisher, action: "rollback" })).toEqual({
    allowed: false,
    reason: "PERMISSION_DENIED",
  });

  const rollbackOperator = staff(["config:rollback"]);
  expect(evaluateConfigAccess({ actor: rollbackOperator, action: "rollback" })).toEqual({ allowed: true });
  expect(evaluateConfigAccess({ actor: rollbackOperator, action: "publish" })).toEqual({
    allowed: false,
    reason: "PERMISSION_DENIED",
  });
});

test("requires the dedicated repair permission to repair delivery", () => {
  expect(evaluateConfigAccess({ actor: undefined, action: "publish" })).toEqual({
    allowed: false,
    reason: "MISSING_CONTEXT",
  });
  expect(canRepairConfigDelivery(undefined)).toEqual({ allowed: false, reason: "MISSING_CONTEXT" });
  expect(canRepairConfigDelivery(staff(["config:history"]))).toEqual({
    allowed: false,
    reason: "GRANT_PERMISSION_DENIED",
  });
  expect(canRepairConfigDelivery(staff(["config:publish", "config:rollback"]))).toEqual({
    allowed: false,
    reason: "GRANT_PERMISSION_DENIED",
  });
  expect(canRepairConfigDelivery(staff(["config:repair"]))).toEqual({ allowed: true });
});
