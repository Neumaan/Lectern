# Lectern

Lectern is an AI workspace for creating and editing artifacts. Its first workflow helps paying customers create and edit decks and share them with guests.

## Language

**Chat**

A conversation between an **Account owner** and the AI that can contain multiple **Artifacts**.

**Artifact**

A saved work product with a stable identity and its own revision history. Its **Artifact type** is chosen at creation and stays fixed for its lifetime. Its published revision can be shared through a link. Its available export formats follow its **Artifact type**.

**Artifact type**

The kind of **Artifact** that determines its content structure, editor, viewer and available export formats. Slides is the launch artifact type. A deck is one artifact of that type.

**Deck**

A Slides **Artifact** containing an ordered collection of editable slides.

**Slide**

An individual page within a **Deck**.

**Source material**

Content used to inform a new **Deck**, including customer uploads, supplied URLs and public sources found by web research.

**Brief**

What an **Account owner** writes to describe the **Deck** they want before submitting it. An unfinished **Brief** is not a **Chat**.
_Avoid_: prompt, in domain text

**Theme**

A reusable set of visual choices for a **Deck**, including colors, fonts, backgrounds and branding. A customer can create a **Theme** from a PowerPoint upload.

**Template**

A reusable starting **Deck** with slide layouts and editable elements. An imported **Deck** can be saved as a **Template**.

**Starter template**

A **Template** that Lectern provides to every customer. **Visitors** can preview the ones made public. **Templates** that customers create stay private.

**Example**

A finished sample **Deck** made by Lectern and shown on the public site. Its **Brief** can be reused as a starting point.

**Sample deck**

The one **Deck** the homepage follows from **Brief** to finished files. It has no page of its own and can't be reused.
_Avoid_: demo, example

**Brand kit**

A customer's reusable set of branding assets and rules, such as logos, colors and typography, for their **Decks**.

**Brand kit editor**

The workspace where an account owner creates and maintains a **Brand kit** for reuse across **Decks** and their PowerPoint exports.

**Visitor**

A person on the public site who is not signed in. Someone who opens a share link is a **Guest**.

**Guest**

A viewer who follows a share link and can comment according to the link's permissions.

**Published revision**

The saved version of an **Artifact** that **Guests** can open through its share link.

**Saved revision**

A recorded version of an **Artifact**. Saving a new revision leaves the **Published revision** in place under manual publishing.

**Share grant**

The permissions that govern **Guest** access to an **Artifact**.

**Live updates**

An opt-in share-link setting that publishes the newest successfully saved revision after a short delay. Off by default; turning it off returns the link to manual publishing.

**Type key**

The stable identifier for an **Artifact type**, stored with the **Artifact** at creation. It selects the editor or viewer and never changes.

**Content ID** (`contentId`)

The route segment that identifies the content to open within an **Artifact**'s accessible revision, such as a `deckPageId` for Slides.

**Account**

The customer relationship identified by one verified email address, whichever sign-in method is used. It has one **Account owner** and one personal **Tenant**.
_Avoid_: profile, login

**Internal user**

Lectern's own identity for a person, stable across sign-in methods and email changes. Domain records refer to it, never to the identity provider's user.
_Avoid_: Clerk user

**Saved preferences**

An **Internal user**'s deck language, regional formatting and personal instructions, applied to new **Chats**.
_Avoid_: settings, user settings

**Account profile**

The display name, verified sign-in email, linked sign-in methods and available avatar shown to an **Account owner**.

**Account owner**

The individual who holds a launch account's subscription and owns its **Decks**.

**Tenant**

The private data boundary for one Lectern account. At launch, each account has one personal **Tenant** owned by its **Account owner**.

**Organization (`OrgId`)**

A reserved future grouping identifier above **Tenant** defined in `@acme/ids` for post-launch multi-user teams. Launch accounts use personal **Tenants** only.

**Subscription terms**

The **Plan**, price, billing currency and monthly **Credits** an **Account owner** agreed to for one paid term. They stay fixed until that term ends.

**Plan**

A paid subscription offer with a price per billing interval and a monthly amount of **Credits**. All plans share the same features.
_Avoid_: tier, package

**Billing catalog**

The **Plans** and **Credit packs** currently offered, with their prices. It is a **Runtime setting**.

**Paid access**

An **Account owner's** right to create, edit, export, publish and use AI while a subscription is paid or in its **Grace period**. Without it, the owner can only view, delete and revoke.
_Avoid_: premium, active account

**Grace period**

The days after a failed renewal during which **Paid access** continues but no new monthly **Credits** arrive.

**Credit**

The unit that pays for billable AI work. An owner sees one balance.
_Avoid_: token

**Credit grant**

A batch of **Credits** from one source, such as a month of a **Plan** or a **Credit pack**, with its own expiry. The balance is the sum of the grants.

**Credit month**

The monthly period, counted from the purchase day, for which a **Plan** grants **Credits**. Annual subscriptions have twelve in a term.

**Credit ledger**

The permanent record of every **Credit** granted, held, charged, released, expired or corrected. Entries are never changed.

**Estimate**

The **Credits** Lectern expects an AI action to cost, shown before approval.

**Slide range**

The approximate number of slides a **Plan's** monthly **Credits** can create. It helps a **Visitor** compare **Plans** and promises no exact amount.
_Avoid_: slide estimate

**Credit pack**

A separately purchased quantity of **Credits** with its own expiry, counted from the purchase date.

**Credit reservation**

**Credits** held for an approved AI action: the **Estimate** plus a margin. It is the most the action can charge. The unused part returns when the action is settled.
_Avoid_: hold, in customer copy

**Billable model usage**

Model consumption confirmed by the provider for an approved billable AI action, including consumption incurred during a failed action.

**Published settings version**

An immutable set of Lectern operating settings recorded when an operator publishes a change or restores earlier settings. The active **Published settings version** supplies settings for new work, and work already in progress keeps the version it started with.

**Runtime setting**

A setting an operator changes by publishing a new **Published settings version**, without a redeploy, such as copy, features, theme or a business limit. Each setting is either a **Runtime setting** or a **Deployment setting**, never both.

**Deployment setting**

A setting fixed for one environment and changed only by a redeploy, such as an origin, a call deadline or the **Workspace session** lifetime.

**Approved tester**

A person the owner has allowed to sign in to a pre-launch environment. Sign-in never registers anyone else, and removing approval ends existing access.

**Workspace session**

The signed-in state that opens the workspace. Lectern creates it on the workspace host after the identity provider verifies a sign-in, and checks it against the identity provider's session on every private request.

**Release identity**

The full commit SHA a deployed surface was built from, reported on its responses. A release qualifies only when every surface reports the candidate's identity. It is unrelated to an **Artifact**'s saved or published revisions.

**Compatible predecessor**

The release every surface served when a candidate was admitted, recorded so rollback can restore it. It must be an earlier commit on the release branch whose required checks passed. Without one, a failed release stops for review instead of rolling back.

**Staff member**

A person who holds at least one **Staff permission**.
_Avoid_: operator, admin

**Staff permission**

One named staff capability, such as publishing settings, that the owner grants to or revokes from a **Staff member**.
_Avoid_: staff role

**Second factor**

The extra sign-in step a **Staff member** completes after an email code or Google sign-in.
_Avoid_: MFA, 2FA

**Operations tenant**

The **Tenant** that holds an environment's **Published settings versions** and their audit history, used for every **Staff member**'s settings actions.
