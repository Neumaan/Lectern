# shadcn/ui Base UI Button research

## Button API

The shadcn/ui Base UI registry exports `Button` and `buttonVariants`. `Button` wraps `@base-ui/react/button`, combines the variant and size classes with `className`, sets `data-slot="button"`, and passes the remaining props to the primitive. `buttonVariants` returns the styling classes independently of the element. The registry supplies shared styling hooks and leaves exact colors, dimensions, and radii to the chosen style. [Button docs](https://ui.shadcn.com/docs/components/base/button#api-reference) · [Button registry source](https://raw.githubusercontent.com/shadcn-ui/ui/main/apps/v4/registry/bases/base/ui/button.tsx)

## Release and license evidence

Checked against the npm registry on 2026-12-20. Versions are the latest published at that time; these observations establish no support commitment. `prepare` appears in the `ky` and `react-dropzone` manifests and does not run for registry tarball installs.

| Package | Version | License | Maintainers | Install scripts |
| --- | --- | --- | --- | --- |
| `@base-ui/react` | 1.10.0 | MIT | oliviertassinari, atomiks | none |
| `lucide-react` | 1.94.0 | ISC | ericfennis | none |
| `@ui-sdk/core`, `@ui-sdk/react` | 0.1.0-beta.26 | Apache-2.0 | shadcn | none |
| `streamdown` | 2.8.3 | Apache-2.0 | matheuss, matt.straka | none |
| `motion` | 15.0.3 | MIT | popmotion, motionone | none |
| `zustand` | 5.1.0 | MIT | daishi, jeremyrh | none |
| `zundo` | 2.3.0 | MIT | charkour | none |
| `@tanstack/react-virtual` | 3.15.4 | MIT | tannerlinsley, alemtuzlak | none |
| `react-moveable` | 0.56.0 | MIT | younkue | none |
| `react-easy-crop` | 6.2.5 | MIT | valentinhervieu | none |
| `@tanstack/hotkeys` | 1.0.1 | MIT | tannerlinsley, alemtuzlak | none |
| `react-dropzone` | 20.2.3 | MIT | rolandjitsu, okonet | `prepare` only |
| `@fontsource-variable/albert-sans` | 5.3.1 | OFL-1.1 | jwr1, lotusdevshack | none |
| `@fontsource-variable/geist-mono` | 5.3.1 | OFL-1.1 | jwr1, lotusdevshack | none |
| `@fontsource-variable/noto-sans-devanagari` | 5.3.2 | OFL-1.1 | jwr1, lotusdevshack | none |
| `@orpc/contract`, `@orpc/server`, `@orpc/client`, `@orpc/openapi`, `@orpc/zod`, `@orpc/tanstack-query` | 1.17.4 | MIT | dinwwwh | none |
| `@tanstack/react-query` | 5.108.9 | MIT | tannerlinsley, alemtuzlak | none |
| `ky` | 2.3.0 | MIT | sindresorhus | `prepare` only |
| `class-variance-authority` | 0.7.1 | Apache-2.0 | joebell93 | none |
| `clsx` | 2.1.1 | MIT | lukeed | none |
| `tailwind-merge` | 3.7.3 | MIT | dcas | none |
| `@testing-library/user-event` | 14.6.15 | MIT | testing-library-bot, kentcdodds | none |
| `storybook`, `@storybook/react-vite`, `@storybook/addon-vitest`, `@storybook/addon-a11y` | 11.0.7 | MIT | ndelangen, tms etc. | none |

`better-result` 3.0.1 evidence is recorded in [errors research](errors-research.md#release-and-license-evidence). `@acme/ui` adds the Base UI, Lucide, CVA, `clsx`, `tailwind-merge` and font packages in Phase 2. `motion`, `zustand`, `zundo`, `@tanstack/react-virtual`, `react-moveable`, `react-easy-crop`, `@tanstack/hotkeys`, `react-dropzone`, UI SDK and `streamdown` are recorded here for the phases that first consume them and are not installed in Phase 2.

| Prop | Supported values | Default |
| --- | --- | --- |
| `variant` | `default`, `outline`, `secondary`, `ghost`, `destructive`, `link` | `default` |
| `size` for buttons with text | `xs`, `sm`, `default`, `lg` | `default` |
| `size` for icon-only buttons | `icon-xs`, `icon-sm`, `icon`, `icon-lg` | Set explicitly |

`variant` and `size` are independent. The `link` variant is a visual treatment for an action button. For navigation, apply `buttonVariants({ variant, size })` to an anchor with `href` or a router link that renders an anchor. Rendering an anchor through the Button primitive with `nativeButton={false}` gives it button semantics. [Button API](https://ui.shadcn.com/docs/components/base/button#api-reference) · [shadcn/ui As Link](https://ui.shadcn.com/docs/components/base/button#as-link) · [Base UI link guidance](https://base-ui.com/react/components/button#rendering-links-as-buttons)

## Base UI behavior and composition

- **Action and form behavior.** Button renders a native `<button>` by default. Its default type is `button`. Set `type="submit"` for form submission. Standard element props, including `disabled`, event handlers, and accessible names, pass through the shadcn wrapper. [Base UI Button docs](https://base-ui.com/react/components/button#usage-guidelines) · [Base UI Button source, v1.10.0](https://raw.githubusercontent.com/mui/base-ui/v1.10.0/packages/react/src/button/Button.tsx) · [Base UI button behavior source, v1.10.0](https://raw.githubusercontent.com/mui/base-ui/v1.10.0/packages/react/src/internals/use-button/useButton.ts)
- **Custom element or trigger.** Base UI `render` takes a React element or a function receiving props and state. `nativeButton` defaults to `true`. Set it to `false` for a non-button element representing an action, such as a `div`, so Base UI supplies the role and keyboard activation. A trigger can itself use `render={<Button />}`. Custom render components must pass through the ref and props to their DOM element. [Base UI Button API](https://base-ui.com/react/components/button#api-reference) · [Base UI composition](https://base-ui.com/react/handbook/composition)
- **Disabled and pending.** The primitive exposes `disabled` state and the `data-disabled` attribute. `focusableWhenDisabled` defaults to `false`. For an action that becomes disabled while pending, Base UI shows how to retain focus with `focusableWhenDisabled` and reference the changing label with `aria-labelledby`. Pending state belongs to the caller. The shadcn example supplies the visual indicator by rendering a separate `Spinner` as a child. [Base UI loading example](https://base-ui.com/react/components/button#loading-states) · [Base UI Button API](https://base-ui.com/react/components/button#api-reference) · [shadcn/ui Spinner example](https://ui.shadcn.com/docs/components/base/button#spinner)
- **State-based styling.** Base UI documents state callbacks for `className` and `style`. The current shadcn wrapper consumes `className` in its class merge and sends the resulting string to the primitive. `style` passes through the wrapper. Treat state-based `className` as a primitive capability and use `data-disabled` for state selectors on the styled wrapper. [Base UI Button API](https://base-ui.com/react/components/button#api-reference) · [Button registry source](https://raw.githubusercontent.com/shadcn-ui/ui/main/apps/v4/registry/bases/base/ui/button.tsx)

## Button documentation examples

| Example | How it is composed |
| --- | --- |
| Size, Default, Outline, Secondary, Ghost, Destructive, Link | Set `size` or `variant`. |
| Icon | Render an icon child with an icon-only `size` and provide an accessible name for the button. |
| With Icon | Render the icon beside the label and mark it `data-icon="inline-start"` or `data-icon="inline-end"` for spacing. |
| Rounded | Apply `className="rounded-full"`. |
| Spinner | Add `Spinner` beside the label with the same `data-icon` placement attribute. The caller supplies loading and disabled behavior. |
| Button Group | Compose multiple controls inside the separate `ButtonGroup`. |
| As Link | Apply `buttonVariants` to a semantic link. |
| RTL | Set direction through shadcn/ui's RTL setup. Use inline start and end for icon placement. |
| Cursor | Pointer cursor is a project CSS or shadcn initialization option. |

[shadcn/ui Button examples](https://ui.shadcn.com/docs/components/base/button) · [shadcn/ui RTL setup](https://ui.shadcn.com/docs/rtl) · [Base UI accessibility](https://base-ui.com/react/overview/accessibility)

## Button Group API and patterns

| Export | What it provides |
| --- | --- |
| `ButtonGroup` | A styled `div` with `role="group"` and `data-slot="button-group"`. `orientation` is `horizontal` by default or `vertical`. Set sizes on each child button. Name the group with `aria-label` or `aria-labelledby`. Tab moves between its controls. |
| `ButtonGroupSeparator` | A styled Separator. Its own `orientation` defaults to `vertical`. Use a horizontal separator to divide rows in a vertical group. The docs recommend separators for styles that lack the visible dividing border provided by outline buttons. |
| `ButtonGroupText` | Inline group text in a `div` by default. Its Base UI `render` composition can use a `Label` with `htmlFor` when it labels an input. |
| `buttonGroupVariants` | The styling helper exported by the registry source. Its variant is `orientation`. |

[Button Group API](https://ui.shadcn.com/docs/components/base/button-group#api-reference) · [Button Group accessibility](https://ui.shadcn.com/docs/components/base/button-group#accessibility) · [Button Group registry source](https://raw.githubusercontent.com/shadcn-ui/ui/main/apps/v4/registry/bases/base/ui/button-group.tsx)

The official examples cover orientation, child sizes, nested groups with spacing, dividers, split actions, Input, Input Group, Dropdown Menu, Select, Popover, and RTL. A split action uses a primary button and a separate secondary button or dropdown trigger. Input and Input Group handle field layout, while Dropdown Menu, Select, and Popover provide their own interaction behavior. Each is composed with `ButtonGroup` as needed. [Button Group examples](https://ui.shadcn.com/docs/components/base/button-group#orientation)

For persistent pressed states, use Toggle or Toggle Group. For an editor toolbar that needs keyboard navigation across mixed controls, evaluate Base UI Toolbar, which has its own keyboard navigation and group semantics. Tooltip can share a trigger with a Button through Base UI `render` composition. These patterns are available independently of Button Group. [ButtonGroup and ToggleGroup](https://ui.shadcn.com/docs/components/base/button-group#buttongroup-vs-togglegroup) · [Base UI Toolbar](https://base-ui.com/react/components/toolbar) · [Base UI trigger composition](https://base-ui.com/react/handbook/composition#composing-multiple-components)

## Official shadcn/ui component catalog

The official **All Components** index lists 66 entries as of December 19, 2026. The inventory below uses that index's scope. AI Elements and the community registry directory have their own indexes. Some entries are recipes, such as Data Table and Date Picker. The component's documentation supplies its installation and composition details. [All Components](https://ui.shadcn.com/docs/components#all-components) · [AI Elements](https://ui.shadcn.com/docs/ai-elements) · [Data Table](https://ui.shadcn.com/docs/components/base/data-table) · [Date Picker](https://ui.shadcn.com/docs/components/base/date-picker)

- **A–B** — Accordion, Alert, Alert Dialog, Aspect Ratio, Attachment, Avatar, Badge, Breadcrumb, Bubble, Button, Button Group.
- **C–D** — Calendar, Card, Carousel, Chart, Checkbox, Code Block, Collapsible, Combobox, Command, Context Menu, Data Table, Date Picker, Dialog, Direction, Drawer, Dropdown Menu.
- **E–M** — Empty, Field, Hover Card, Input, Input Group, Input OTP, Item, Kbd, Label, Marker, Menubar, Message, Message Scroller.
- **N–S** — Native Select, Navigation Menu, Pagination, Popover, Progress, Questionnaire, Radio Group, Resizable, Scroll Area, Select, Separator, Sheet, Sidebar, Skeleton, Slider, Spinner, Switch.
- **T** — Table, Tabs, Textarea, Toast, Toggle, Toggle Group, Tooltip, Trace, Typography.

[Official component index](https://ui.shadcn.com/docs/components#all-components)

## Phase 2 coverage

For full Button coverage in `@acme/ui`, preserve all six variants, eight sizes, both Button exports, Base UI behavior and composition, and the four Button Group exports. The shared UI examples can cover each variant and size, action and submit semantics, leading and trailing icons, a named icon-only button, rounding, pending and disabled focus behavior, styled navigation, RTL, both group orientations, group text and separator, nesting, and a split dropdown. The remaining catalog entries can be tracked independently as components or recipes that the product adopts. [Button API](https://ui.shadcn.com/docs/components/base/button#api-reference) · [Button Group API](https://ui.shadcn.com/docs/components/base/button-group#api-reference) · [Official component catalog](https://ui.shadcn.com/docs/components#all-components)
