# 05. Issue Tenant-scoped object access

Status: done

**What to build**

Build `@acme/storage` and exercise its key and authorization contract with the approved provider fake.

**Blocked by**

None.

**Spec coverage**

[Phase 3 stories 15, 16, 17](../spec.md#user-stories)

## Acceptance criteria

- [x] Expose the shared storage boundary. Assign opaque server-generated keys scoped to the Tenant and object class, and use distinct keys for replacements.
- [x] Through the public storage contract and an approved provider fake, prove authorized access and denied signing for missing ownership, a second Tenant, and missing grants.
- [x] Prove guest policy excludes private originals. Specify that fresh guest requests enforce the active Share grant, including cache paths. Phase 13 owns the live guest and revocation proof.

## Comments

Verified in `packages/storage/tests/lib/{access,keys,service}.test.ts`: tenant-scoped keys, distinct replacement keys, owner/non-owner/cross-tenant/expired-entitlement checks, guest read-only enforcement bound to `tenantId` and `artifactId`, private-original exclusion, and fail-closed missing-grant handling. Live R2 verification belongs to Phase 5 and live guest revocation belongs to Phase 13.
