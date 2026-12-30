# 08: Complete shared controls and forms

Status: done

**What to build:** Let consumers assemble accessible form and action flows using shared Base UI controls.

**Blocked by:** [07. Apply Authorship to both app shells](07-apply-authorship-to-both-app-shells.md#07-apply-authorship-to-both-app-shells)

## Acceptance criteria

- [x] Start with a failing Storybook interaction test for a keyboard-operated shared form or action. Verify accessible names, validation feedback and activation behavior.
- [x] Cover Button, Button Group, Checkbox, Combobox, Field, Input, Input Group, Input OTP, Label, Native Select, Radio Group, Select, Slider, Switch, Textarea, Toggle and Toggle Group.
- [x] Demonstrate the complete Button and Button Group interfaces, including all six Button variants, eight sizes, documented compositions and icon-only naming.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/ui/stories/forms.stories.tsx`, `packages/ui/tests/lib/forms.test.tsx` and `packages/ui/tests/lib/button.test.tsx`, which renders all six variants and eight sizes.
