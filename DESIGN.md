# Scran design

The design contract for every screen. Tokens live in `mobile/src/theme.ts`, and focus and selection styles in `mobile/src/global.css`. If a screen needs something that isn't here, add it here first.

## Where it comes from

Scran is used in a student kitchen: the fridge, the cupboard, the yellow reduced sticker on a pack of chicken thighs. The palette and the one bold detail come from there, not from a style menu.

## Colour

| Token | Hex | Role |
|---|---|---|
| `ground` | `#F3F4F1` | Fridge white. Page background, a cool green-grey. |
| `surface` | `#FFFFFF` | Cards, inputs, list rows. |
| `ink` | `#1C201E` | Cast iron. Text, selected chips, the auth panel. |
| `inkSoft` | `#565C58` | Secondary text. Passes AA on both grounds. |
| `beet` | `#8A1C4A` | Beetroot. Primary buttons, links, the active tab, over-budget. |
| `sticker` | `#FFD23F` | Reduced-sticker yellow. Only deals and food that must be used soon. |

Yellow is never decoration. If it's on screen, money or food waste is involved.

## Type

Two faces, each picked for a job the app does:

- **Atkinson Hyperlegible Next** (400/500/600/700) for everything you read. The Braille Institute designed it so look-alike characters (1, l and I; 0 and O; 5 and S) stay distinct. In Scran the small text is use-by dates, prices and allergen lists, where a misread matters.
- **Barlow Semi Condensed** (600/700) for headings and big numbers. It has the narrow, bold voice of a supermarket shelf-edge label, so "£28.60 left" reads like a price tag.

The scale takes big steps (46/32/22/16/14/12) so hierarchy reads without colour. Prices use tabular figures. We replaced Bricolage Grotesque because it's one of the faces AI tools pick by default.

## Signature detail

The **sticker**: a small yellow label, tilted about 2°, like a supermarket reduced sticker. It marks "Use by tomorrow", "12 reduced", "Uses 3 things in your pantry" and the cheapest shop. Spend the boldness there and nowhere else.

## Layout

- Phone first. Bottom bar for Today, Plan, List, Pantry and Shops. Budget, Alerts and You are reached from Today.
- At 900 px and wider, a left rail holds all eight sections and content centres at 640 px (880 for Today, Plan and Shops).
- Cards are white, 16 px radius, with a 1 px hairline and no shadow. Rows inside a card are divided by hairlines.
- The page title sits on the ground, never in a banner. No eyebrows or kicker labels above headings.

## States

- Focus: 2 px blue (`#1D5FD0`) ring through `:focus-visible`, so keyboard only.
- Empty states say what to do next in one sentence, with one action.
- Errors sit next to the field that caused them, in beetroot.
- Offline: a yellow-wash notice saying the data is the saved copy.
- Reduced motion is respected. Motion is limited to pressed states.

## Charts

The budget history is one series, so it has no legend. Bars have 4 px rounded tops and the budget is a dashed line. Over-budget bars are beetroot **and** labelled "over", so colour is never the only cue. Hover or tap shows that week's figure below the chart.

## Words

Plain British English. "Use by tomorrow", not "Expires in 1 day". Every price says where it came from and that it's an estimate (D2). No exclamation marks.
