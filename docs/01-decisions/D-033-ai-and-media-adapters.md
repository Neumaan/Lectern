# D-033 — AI and media adapters

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §§13, 25–26; techstack research set
- **Status:** accepted

## Decision

The Vercel AI SDK is the model and streaming interface and Mastra handles agent orchestration. Model names, providers, roles, prompts and limits are runtime configuration. The app selects models internally. The AI can combine supplied material with public web sources while preparing a deck. Retain citations and available source locations with the evidence and surface material contradictions. The search provider remains open. [Job progress](D-026-jobs-and-progress.md) · [Guest citation visibility](../03-spec/sharing-comments.md#publishing)

When a slide needs an image and the customer has supplied no suitable asset, source a stock photo or generate an image automatically. Stock photos use **Pexels first, and Unsplash only after production approval**, with attribution and download tracking recorded per asset. The app selects the provider internally. Generated-image provider selection remains open while providers and models are compared.

Source handler assignments and their verification status are recorded in the [import spec](../03-spec/import-export.md#import). Prompt-injection defences are not graded: we have not tested how many injection types the system can take, so no defence is claimed here.

## Consequences

Use a stronger model role for outlines, slide generation and cloning where that feature is enabled. Use a lower-cost role for simple rewrites and moderation. Cache the shared layout and theme instruction block where the configured provider supports it.
