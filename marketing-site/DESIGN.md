# GRISTORA Marketing Website Design System

**Status:** Owner-approved visual direction for the public marketing website.  
**Scope:** This document applies only to files and experiences under `marketing-site/`.  
**Primary reference:** The owner-approved GRISTORA brand-board image shared in the project conversation (logo options, brand architecture, palette, typography and website hero concept).

**Current layer:** Section "DS v2" at the end of this file is the working source of truth from Wave 1 onward. Sections 1–12 stay in force for brand identity, scope, claims and quality gates. Where DS v2 replaces an older rule, the older heading carries a "Superseded by DS v2 §x" note.

This is the implementation source of truth for the marketing website's visual language. It does not define or govern the product application's UI, product architecture, APIs, data model, mobile app, roadmap or Claude's product-development work.

## 1. Design intent

**Owner decision — 27 November 2026: Editorial Light is the single marketing design direction.** Linear contributes precision, content hierarchy and readable product evidence; Aesop contributes warm paper surfaces, authentic photography and editorial whitespace. No separate Technical Dark theme, dark-mode switch or recurring dark technical sections. Keep Forest Green brand anchors (the existing hero, header/footer where appropriate, restrained closing CTA). Product screenshots retain their original colours. High-contrast accessibility is not a second brand theme. This decision applies only to marketing-site.

The website should feel **premium, confident, editorial, technical and human**. It speaks first to professional breweries, while keeping the Homebrewers audience distinct and secondary.

The approved visual reference combines:
- Deep forest-green brand surfaces and warm amber-gold accents.
- Warm stone-beige canvases and restrained slate supporting text.
- Generous whitespace, calm editorial hierarchy and clear conversion paths.
- Rounded cards, panels, image frames and pill-shaped calls to action.
- Real, authentic brewery photography when licensed assets are available.
- A disciplined combination of modern sans-serif typography and occasional editorial serif accents.

Do not turn the site into a generic dark-tech dashboard, a playful craft-beer shop, or a product-app mockup.

## 2. Brand palette

> **Superseded by DS v2 §1** for token names, ramps and the colour audit rule. The four brand colours below do not change.

Use these approved core colours consistently. Existing CSS custom properties should remain the implementation interface; avoid scattering new literal hex values through components.

| Token | Value | Intended use |
|---|---|---|
| Forest Green | `#0B2F26` | Primary brand, hero/dark panels, strong headings and footer accents |
| Amber Gold | `#F4A261` | Primary action, highlights, small brand accents and active states |
| Stone Beige | `#F7F6F3` | Main light canvas, quiet surfaces and whitespace |
| Slate Gray | `#475569` | Secondary text, supporting labels and subdued UI |

### Editorial Light surface and semantic tokens

Reuse the existing marketing CSS variables in `src/styles/global.css` and `src/styles/stitch-layout.css`. The names below describe semantic roles; MQ-03 maps them to the existing variables or introduces aliases only where needed. Do not create a second token system or edit the product token file.

| Role | Value | Existing interface / use |
|---|---|---|
| surface-0 | `#F7F6F3` | --page; default stone-paper canvas |
| surface-1 | `#F0EFEB` | --sx-band; quiet editorial bands |
| surface-2 | `#FFFFFF` | --surface / --sx-card; cards and screenshot frames |
| text-primary | `#0B2F26` | --ink / --forest; headlines and primary text |
| text-secondary | `#475569` | --muted; readable supporting copy |
| border-subtle | existing --line | Decoration only; not a meaningful control boundary |
| border-strong | `#777C73` | Candidate meaningful control and focus boundary; verify actual states |
| accent-text | `#8B4A1F` | --amber; accessible text tone on paper |
| accent-fill | `#F4A261` | --amber-fill; single amber primary action |
| accent-ink | `#0B2F26` | --amber-ink; text on amber |
| success / warning / error / info | `#24643B` / `#875000` / `#A12727` / `#225EAA` | Candidate semantic text colours on paper, only for real feedback; icon and meaningful text required |

Computed WCAG contrast on the three opaque light surfaces, minimum ratio: primary 12.60:1, secondary 6.59:1, accent text 5.89:1, strong border 3.71:1, success 6.16:1, warning 5.74:1, error 6.44:1, info 5.62:1. Forest text on amber 7.03:1; amber fill against stone paper 1.91:1, so use a distinguishable boundary when required. These are sRGB colour-pair calculations, not a page accessibility certification. Check computed states, opacity, images and focus separately.

Retain existing on-dark brand-anchor colours only for the permitted brand sections; no dark technical design mode. Respect prefers-contrast: more and forced-colors: active with visible boundaries, readable system colours and focus; avoid blanket forced-color-adjust:none. Do not add an ordinary theme selector.

### Colour rules
- Forest Green is the anchor; Amber Gold is an accent, not a second dominant background.
- Use Stone Beige instead of stark white for large light surfaces where appropriate.
- Use Slate Gray for supporting information, not low-contrast body text.
- Preserve accessible text contrast. Do not place small amber text on light beige or small dark-green text on amber unless contrast is verified.
- Do not introduce extra brand colours without a clear semantic need and documented rationale.
- Gradients, glow effects and saturated decorative colour fields are not part of the core identity.

## 3. Logo and brand lockups

Use only the owner-approved GRISTORA vector artwork already maintained in `public/brand/`.

- Primary public identity: GRISTORA.
- Descriptor: **Brewing Intelligence**.
- Supporting brand line where suitable: **Clarity for every brew.**
- Use the approved full lockup when space permits; use the approved symbol for compact navigation, favicon and small-format contexts.
- Select the dark or light lockup according to the background; maintain clear contrast and adequate clear space.
- Preserve original proportions, spacing, lettering and emblem geometry. Never redraw, skew, stretch, recolour arbitrarily or recreate the wordmark with ordinary text.
- Do not use draft logo files for public-facing pages.
- Do not add unapproved slogans or change the descriptor.

## 4. Typography

> **Superseded by DS v2 §2** for the type scale, the serif rule and the minimum text size.

Use the brand-board typography direction:

| Role | Family | Guidance |
|---|---|---|
| Display and sans-serif headings | Plus Jakarta Sans | Strong, clear, contemporary; use restrained weight and tight but readable tracking |
| Body, navigation and interface | Inter | Highly legible, neutral and consistent |
| Editorial accent | Existing approved serif treatment | Use sparingly for short emphasis or supporting editorial lines, not for UI controls or long body copy |

### Type hierarchy
- Editorial Light candidate scale: fluid hero 40–72px, section 30–48px, body 16–18px, longer reading measure about 55–70 characters. MQ-03/06 validate existing values and long TR text before implementation; never force line counts or fixed heights.
- One clear H1 per page, followed by logically nested H2/H3 sections.
- Headlines should be concise and confident; avoid oversized all-caps blocks.
- Body copy should be comfortable to scan, with adequate line height and sensible line length.
- Use consistent font weights; avoid excessive bold text and letter spacing.
- Load web fonts efficiently and retain robust system-font fallbacks.

## 5. Shape, radius and component geometry

> **Superseded by DS v2 §4** for the radius and elevation tokens and the border-or-shadow rule.

Rounded geometry is a defining part of the approved reference. Avoid sharp, square-cornered UI.

Recommended shared tokens:

| Token | Value | Apply to |
|---|---:|---|
| Small control / chip | 10–12px | Compact inputs, tags and small utility surfaces |
| Card | 18px | Audience, feature, workflow and content cards |
| Large panel | 24px | Hero containers, large feature panels and prominent visual sections |
| Pill | 999px | Primary/secondary CTA buttons and pill controls |

- Cards should have consistent radii within a component family.
- Use subtle borders and restrained shadows; do not stack heavy borders and heavy shadows.
- Buttons should be pill-shaped, with comfortable horizontal padding and clear hover/focus/disabled states.
- Inputs must remain accessible and usable; rounded styling must not reduce clarity.
- Avoid nested rounded boxes without a meaningful content hierarchy.

## 6. Layout, spacing and responsive behaviour

> **Superseded by DS v2 §3** for the container, gutter, section rhythm and stack tokens.

Use the existing 1240px maximum content shell as the starting point. Candidate shared spacing scale 4/8/16/24/32/48/64/96px, conceptual grid 12/8/4 desktop/tablet/mobile, fluid clamp values where appropriate. Prefer CSS Grid/Flexbox and logical properties; set min-inline-size:0 for flexible content. Avoid hiding overflow to conceal errors. Technical sections use paper/white surfaces, legible original product screenshots and precise captions rather than dark panels.

- Use a consistent centred content container and shared spacing scale.
- Prefer generous section spacing and whitespace over decorative separators.
- Align headings, cards, images and CTA groups to a clear grid.
- Use consistent card gaps; do not let each page invent its own spacing rules.
- On desktop, use editorial split layouts where useful: message and CTA on one side, supporting brewery visual on the other.
- On tablet, simplify multi-column layouts before content becomes cramped.
- On mobile, stack content in a deliberate reading order, preserve comfortable gutters and make CTAs easy to tap.
- Prevent horizontal overflow at narrow widths; test at 320px and 390px as well as tablet and desktop widths.
- Preserve visible keyboard focus and usable layouts at 200% zoom.

## 7. Photography and illustration

> **Extended by DS v2 §9** for frame radius, image ratios and the contrast overlay token.

The reference direction favours authentic brewery environments: stainless-steel fermentation tanks, production floors, brewing teams and real brewing activity.

- Prefer high-quality, rights-cleared photography for hero and audience imagery when available.
- Do not download, publish or imply permission for unlicensed images.
- Until approved photography is supplied, retain the existing original editorial SVG illustrations as clearly illustrative placeholders.
- Do not present illustrations as customer sites, product screenshots or evidence of live product functionality.
- Keep image treatment restrained, with rounded frames and natural tonal integration into the palette.
- Maintain descriptive alt text for informative images; decorative images should not create redundant screen-reader output.

## 8. Page and conversion patterns

- Professional Breweries is the primary commercial path and should receive the clearest homepage hierarchy and primary CTA.
- Homebrewers is a separate, secondary audience path; do not blend the two audiences into one ambiguous offer.
- Use a consistent header, footer, navigation, breadcrumb and CTA language across all public pages.
- Make primary and secondary actions visually distinct; avoid multiple competing primary buttons in one section.
- Pricing, plan comparison and configuration-preview pages must preserve their existing non-live/disclaimer language.
- Do not imply that login, account creation, purchase, payment, trial, subscription or production workflows are live unless explicitly verified and approved.
- Do not invent customer logos, testimonials, usage statistics, outcomes, certifications, integrations or product screenshots.

## 9. Motion and interaction

> **Extended by DS v2 §5** for motion tokens and the scroll reveal rule.

- Keep motion subtle, purposeful and short; it should clarify interaction rather than decorate the page.
- Respect `prefers-reduced-motion`.
- Provide visible hover, focus, active and disabled states.
- Do not rely on colour alone to communicate state.
- Avoid parallax, looping animation, excessive transitions and motion that distracts from the content.

## 10. Accessibility and quality gates

Every marketing-site change must preserve:
- Semantic HTML and a logical heading hierarchy.
- Keyboard access to all interactive controls.
- Visible focus indicators and accessible names.
- Sufficient colour contrast.
- Responsive behaviour at 320, 390, 768, 1024 and 1440px widths.
- Usability at 200% zoom.
- Reduced-motion support.
- Meaningful image alt text and no fabricated UI affordances.

Run the marketing-site checks and browser/accessibility tests documented in `README.md`. Follow the mandatory [Marketing VQG visual test flow](DESIGN-EXCELLENCE.md#61-repeatable-visual-test-flow-owner-decision-27-november-2026) on each applicable visual change: exact-head evidence, EN/TR responsive screenshots, geometry, contrast/focus/axe, reviewed before/after and defect triage. Automated checks do not replace visual review on desktop and mobile. No open P0/P1 visual defects at visual acceptance. Keep existing hard checks; new geometry checks start in report mode, then become gates after validation. Protected screenshot baselines and workflow rules remain unchanged.

## 11. Implementation rules

- Keep all work within `marketing-site/`.
- Prefer shared CSS variables and reusable components over page-specific visual overrides.
- When adding a new component, use the existing tokens and established site patterns.
- Do not create a competing palette, radius scale, type system or one-off button language.
- Do not edit product application code, APIs, Rust engine, data model, iOS app, internal product identifiers, product roadmap or product-development task queues.
- This document governs only the marketing website. Product UI and product engineering must follow their own separate instructions and sources of truth.

## 12. Conflict resolution

For the public marketing website:
1. This `marketing-site/DESIGN.md` governs visual implementation.
2. `marketing-site/BRAND-ASSETS.md` governs approved asset filenames, logo asset usage and the recorded brand palette.
3. The owner-approved brand-board image is the visual reference for the overall look and feel.
4. `marketing-site/README.md` governs website scope, build, QA and deployment instructions.

If older general strategy notes or exploratory design directions conflict with this document, do not silently reintroduce the conflicting direction into the marketing website. Keep the change within `marketing-site/` and request owner clarification only when the approved reference itself is ambiguous.

---

## DS v2 (owner decision 30 December 2026)

**Status:** This section is the implementation source of truth for visual work from Wave 1 onward.
**Scope:** `marketing-site/` only. Brand colours, logo geometry and the descriptor do not change. DS v2 is a refinement of the approved direction: the same DNA, applied with studio discipline.
**Owner decisions used here:**

- **D-01 — approved 2026-12-30.** Newsreader italic is the editorial accent. See §2.
- **D-03 — approved 2026-12-30.** Development caveats are collected in one status bar. See §10.
- **D-06 — deferred.** There is no About page. Do not add an About link to the menu or the footer.

Record the decision in each issue with this line: `Owner decision 2026-12-30: D-0x approved as written in the uplift plan.`

### §1 Colour

**Audit rule.** Literal hex and rgb values live in `src/styles/tokens.css` only. Every other CSS file uses a token. Run `node scripts/audit-css-tokens.mjs --strict`; it fails on a literal colour outside `tokens.css`.

**Alias rule.** Old names stay defined so no page breaks: `--page`, `--band`, `--forest`, `--ink`, `--surface`, `--muted`, `--soft`, `--amber`, `--amber-fill`, `--amber-ink`, `--amber-tint`, `--sx-band`, `--sx-card`, `--sx-soft`, `--sx-forest-2`. New code uses the new names only.

#### Table A — Text and accent colours on paper

Ratios are WCAG 2.x contrast against the three opaque light surfaces. Normal text needs 4.5:1. Large text and meaningful control boundaries need 3:1.

| Token | Value | Role | vs stone-0 | vs stone-1 | vs white | Result |
|---|---|---|---:|---:|---:|---|
| `--forest-900` | `#0B2F26` | Headings, body text, dark panels | 13.41:1 | 12.60:1 | 14.50:1 | Pass on all three |
| `--forest-800` | `#123E33` | Second surface inside a dark panel | 11.03:1 | 10.36:1 | 11.92:1 | Pass on all three |
| `--forest-700` | `#1C4D40` | Hover and border on a dark panel | 8.89:1 | 8.35:1 | 9.61:1 | Pass on all three |
| `--slate-600` | `#475569` | Supporting text, captions | 7.01:1 | 6.59:1 | 7.58:1 | Pass on all three |
| `--amber-text` | `#8B4A1F` | Amber text on paper | 6.27:1 | 5.89:1 | 6.78:1 | Pass on all three |
| `--focus-ring` | `#0066CC` | Focus outline on paper | 5.15:1 | 4.84:1 | 5.57:1 | Pass (3:1 non-text) |
| `--amber-500` | `#F4A261` | Primary button fill | 1.91:1 | 1.79:1 | 2.06:1 | Fill only. Never text. |
| `--amber-600` | `#E08A45` | Primary button hover fill | 2.46:1 | 2.31:1 | 2.66:1 | Fill only. Never text. |

#### Table B — Colour pairs used on the page

| Foreground on background | Ratio | Verdict |
|---|---:|---|
| `--forest-900` on `--white` | 14.50:1 | Pass |
| `--forest-900` on `--stone-0` | 13.41:1 | Pass |
| `--forest-900` on `--stone-1` | 12.60:1 | Pass |
| `--forest-900` on `--forest-100` | 11.94:1 | Pass |
| `--forest-900` on `--amber-100` | 12.29:1 | Pass |
| `--slate-600` on `--forest-100` | 6.24:1 | Pass |
| `--amber-text` on `--amber-100` | 5.75:1 | Pass |
| `--forest-900` on `--amber-500` | 7.03:1 | Pass |
| `--forest-900` on `--amber-600` | 5.45:1 | Pass |
| `--stone-0` on `--forest-900` | 13.41:1 | Pass |
| `--stone-0` on `--forest-800` | 11.03:1 | Pass |
| `--amber-500` on `--forest-900` | 7.03:1 | Pass |
| `--amber-text` on `--forest-900` | 2.14:1 | **Fail. Do not use.** Use `--amber-500` on dark. |

#### Table C — Surface and boundary tones

Surfaces are not text colours. They separate content; they do not carry meaning alone.

| Token | Value | Role | vs stone-0 | vs stone-1 | vs white |
|---|---|---|---:|---:|---:|
| `--stone-0` | `#F7F6F3` | Default page canvas | 1.00:1 | 1.06:1 | 1.05:1 |
| `--stone-1` | `#F0EFEB` | Quiet band | 1.06:1 | 1.00:1 | 1.15:1 |
| `--stone-2` | `#E8E7E3` | 1px card border | 1.14:1 | 1.08:1 | 1.24:1 |
| `--stone-3` | `#D9D7D1` | Stronger separator | 1.33:1 | 1.25:1 | 1.44:1 |
| `--white` | `#FFFFFF` | Cards, screen frames | 1.05:1 | 1.15:1 | 1.00:1 |
| `--forest-100` | `#E3EBE7` | Forest tint, badge and selected row | 1.12:1 | 1.05:1 | 1.21:1 |
| `--amber-100` | `#FCE9DA` | Amber tint, badge | 1.09:1 | 1.02:1 | 1.18:1 |

**Method note.** These numbers are sRGB relative-luminance calculations on opaque colour pairs. They are not a page accessibility certification. Check hover, focus and disabled states, alpha compositing, text over photographs and `forced-colors: active` separately. `--line`, `--line-faint` and `--line-quiet` are translucent and stay decorative. Use `--stone-2` or `--stone-3` for a boundary that separates content.

**Rules.**

1. Forest green is the anchor. Amber is an accent, never a second dominant background.
2. Amber text on paper uses `--amber-text`. Amber on a dark panel uses `--amber-500`.
3. Amber fills carry `--forest-900` text only. An amber fill on a paper surface needs a visible boundary when it must be seen as a control.
4. Do not add a brand colour without a documented semantic need and owner agreement.
5. Do not add a dark technical theme, a theme switch or recurring dark technical panels.

### §2 Typography

| Token | Value | Use |
|---|---|---|
| `--font-display` | `"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif` | All headings |
| `--font-body` | `"Inter Variable", "Inter", system-ui, sans-serif` | Body copy and interface |
| `--font-serif` | `"Newsreader", Georgia, "Times New Roman", serif` | `<em>` inside a heading, and short quotes only |

| Token | Size | Line height | Weight | Tracking |
|---|---|---:|---:|---:|
| `--fs-display` | `clamp(2.75rem, 1.6rem + 4.6vw, 4.75rem)` | 1.02 | 650 | -0.035em |
| `--fs-h1` | `clamp(2.5rem, 1.7rem + 3.2vw, 4rem)` | 1.05 | 650 | -0.03em |
| `--fs-h2` | `clamp(1.875rem, 1.4rem + 1.9vw, 3rem)` | 1.1 | 650 | -0.025em |
| `--fs-h3` | `clamp(1.25rem, 1.1rem + .6vw, 1.5rem)` | 1.25 | 600 | -0.01em |
| `--fs-lead` | `clamp(1.0625rem, 1rem + .3vw, 1.25rem)` | 1.6 | 400 | normal |
| `--fs-body` | `1rem` | 1.6 | 400 | normal |
| `--fs-small` | `.875rem` | 1.5 | 400 | normal |
| `--fs-eyebrow` | `.75rem` (12px) | 1.3 | 650 | .14em, uppercase |

**Rules.**

1. **No serif in headings.** Serif appears only inside `<em>`, in italic, at weight 400. `src/styles/base.css` sets this and it is the only place that may do it.
2. **Minimum text size is 12px.** `--fs-eyebrow` is the floor. Never write `11px`, `.6875rem` or a smaller value.
3. **Measure.** Body copy is at most `68ch` (`--measure-body`). A lead paragraph is at most `56ch` (`--measure-lead`).
4. **Wrapping.** Headings use `text-wrap: balance`. Paragraphs use `text-wrap: pretty`. This matters for long Turkish lines.
5. One H1 per page, then logical H2 and H3. Do not skip a level.
6. `<em>` inherits the heading colour. Do not force `--amber-text` on it: that token fails on `--forest-900`.
7. Load web fonts efficiently and keep system-font fallbacks.

**D-01 serif implementation (approved 2026-12-30).**

- Dependency: `@fontsource/newsreader` (one dependency, allowed for WP-04). Record in the issue: `D-01 approved 2026-12-30`, and request the dependency review that `AGENTS.md` requires.
- Imported faces: `latin-400-italic`, `latin-ext-400-italic`, `latin-500-italic`, `latin-ext-500-italic`. No upright Newsreader face is imported.
- `--font-serif` is set to `"Newsreader", Georgia, "Times New Roman", serif` in `src/styles/tokens.css`.
- `src/components/FontPreload.astro` preloads the Latin italic face on every page and the Latin-ext italic face on `/tr/` pages.
- Budget: the added font payload is at most 40 KB per page view. Measure it in the PR.

### §3 Space, grid and section rhythm

| Token | Value |
|---|---|
| `--container` | `1240px` |
| `--container-narrow` | `880px` |
| `--gutter` | `clamp(20px, 4vw, 32px)` |
| `--section-y` | `clamp(4rem, 2.5rem + 6vw, 8rem)` |
| `--section-y-tight` | `clamp(3rem, 2rem + 4vw, 5rem)` |
| `--stack-xs` / `-s` / `-m` / `-l` / `-xl` | `8px` / `16px` / `24px` / `40px` / `64px` |

**Rules.**

1. Every `<section>` uses exactly one rhythm class: `.section`, `.section--tight`, or a combination with `.section--band` and `.section--dark`. Do not write a page-specific `padding-block` on a section.
2. Use `.container` for normal pages and `.container-narrow` for text-led pages.
3. Use the `stack-*` utilities for vertical flow instead of ad-hoc margins.
4. Grid is 12 columns on desktop, 8 on tablet, 4 on mobile.
5. Use `minmax(0, 1fr)` and `min-inline-size: 0` on flexible columns. Never hide overflow to cover a layout error.
6. A heading must not break one word per line. If it does, fix the grid column template. This applies to the "Know the scope before the detail" block on `/breweries/`.

### §4 Shape and elevation

| Token | Value | Use |
|---|---:|---|
| `--radius-sm` | `10px` | Chip, input |
| `--radius-card` | `18px` | Card |
| `--radius-panel` | `24px` | Large panel, photo frame, screen frame |
| `--radius-pill` | `999px` | Button |

| Token | Value | Use |
|---|---|---|
| `--shadow-1` | `0 1px 2px rgba(11,47,38,.06), 0 1px 1px rgba(11,47,38,.04)` | Resting card |
| `--shadow-2` | `0 12px 28px -12px rgba(11,47,38,.18)` | Hover, open menu |
| `--shadow-3` | `0 32px 64px -24px rgba(11,47,38,.32)` | Screen frame, hero panel |

**Rules.**

1. **Border or shadow, not both heavy.** A card uses either `1px solid` with `--stone-2` plus `--shadow-1`, or a surface colour difference alone.
2. A resting card never uses a shadow heavier than `--shadow-1`. Hover may use `--shadow-2`.
3. Buttons are pill shaped. Height is 44px (md) or 52px (lg).
4. Do not nest rounded boxes without a real content hierarchy.

### §5 Motion

| Token | Value |
|---|---|
| `--ease-out` | `cubic-bezier(.2,.7,.2,1)` |
| `--dur-1` / `--dur-2` / `--dur-3` | `150ms` / `240ms` / `480ms` |
| `--reveal-distance` | `12px` |
| `--reveal-stagger` | `60ms` |

**Reveal rule.** An element fades from `opacity 0` to `1` and moves from `translateY(12px)` to `0` over `--dur-3`. Siblings are staggered by `--reveal-stagger`. One short `IntersectionObserver` script drives all of them (`public/scripts/reveal.js`). The `.js-reveal` class is added by script only, so content stays visible when JavaScript is off. With `prefers-reduced-motion: reduce` there is no animation and no dimming.

**Rules.** No parallax. No looping animation. No autoplaying video. Always provide visible hover, focus, active and disabled states. Never use colour alone to show state.

### §6 Numbering

`01 / 02 / 03` markers are allowed only on content that has a real order: brew day steps, connection steps, how-it-works steps, scroll story steps.

Feature cards and module cards carry no numbers. They carry one icon each (§7).

### §7 Icons

- Source: Lucide (ISC licence). Do not install the package. Copy the needed SVG files into `public/icons/` and add `public/icons/LICENSE-lucide.txt` with the licence text and the pinned release tag.
- Normalise each file: `stroke="currentColor"`, `stroke-width="1.5"`, `fill="none"`, no `width` or `height`, `viewBox="0 0 24 24"`.
- Sizes: 20px inline, 24px in a card.
- One icon per feature and one per module. Keep the mapping in `src/data/icons.ts`.
- Icons are decorative by default: `aria-hidden="true"`. Give a label only when the icon carries the meaning on its own.

### §8 Product screens (`ScreenFrame`)

1. Outer box: `--white` background, `--radius-panel`, `padding: 10px`, `1px solid --stone-2`, `--shadow-3`.
2. Top strip, 36px: the screen name on the left (`--fs-small`, weight 600) and a "Concept" chip on the right. **No fake window dots.**
3. The image takes `aspect-ratio` and `object-position` from data. A screen is never shown truncated. If a crop is needed, crop on purpose and add a 48px fade to `--white` at the bottom.
4. **Never render a "the source image is cut off" note.**
5. The caption sits outside the frame: title in weight 600, then one sentence in `--slate-600`, then a small "Open full size" link with an icon.
6. When only a Turkish screen exists, show a small "Turkish interface" chip. Do not fake an English screen.

### §9 Photography

1. Every photo frame uses `--radius-panel`.
2. Hero images run full width. Content images use 16:9 or 4:5. Category heroes may use 21:9.
3. Text over a photo uses `--overlay-forest`. This is a contrast layer, not decoration. Keep the text at 4.5:1 or better on the darkest part of the gradient.
4. All new images share one colour grade: warm, low saturation, green-shifted shadows, shallow depth of field, no readable text, no logo, no identifiable face, no visible product interface.
5. Record every generated image in `PHOTO-ASSETS.md` with its key, prompt, model, date, the word "generated", and EN and TR alt text.
6. Decorative images use `alt=""`. Informative images get a descriptive alt text.

### §10 Component inventory and known gaps

The v2 component set lives in `src/components/ui/`. Each component takes its values from tokens only.

| Component | Job |
|---|---|
| `Button.astro` | `variant` primary / secondary / ghost / on-dark, `size` md / lg |
| `Eyebrow.astro` | One eyebrow style, on paper or on dark |
| `SectionHeader.astro` | Eyebrow, H2 with optional `<em>`, lead, `align` start / split / center |
| `Card.astro` | `variant` feature / link / quiet / dark, optional icon |
| `Chip.astro` | Neutral, amber and forest badges |
| `StageBadge.astro` | One dot plus a short label, full label in a visually hidden span |
| `ScreenFrame.astro` | §8 |
| `PhotoFrame.astro` | Photo wrapper with ratio and optional overlay |
| `StatusBar.astro` | D-03: one line under the header, one shared sentence per language |
| `CtaBand.astro` | Closing dark panel |
| `Callout.astro` | `variant` scope / note |
| `ScrollStory.astro` | Sticky text with a changing screen |
| `CompareTable.astro` | Accessible, horizontally scrollable table |
| `MegaMenu.astro` | D-02 product and resource menus |
| `Icon.astro` | Inline SVG from `public/icons/<name>.svg` |

`/styleguide/` is an internal page that shows every component and state. It is `noindex`, is not in the sitemap and is not in the navigation.

**Delivery status.** `src/styles/tokens.css` and `src/styles/base.css` are in place. The components above are the target for the component package; do not assume one exists until it is merged.

**Open follow-ups, recorded here so they are not lost:**

1. The `--technical-legacy-*` tokens are still referenced by the `.technical-section` rules in `src/styles/global.css` (the home page editorial-light technical story block). No built page uses a dark technical theme. Delete both the tokens and the rules together after the home page redesign replaces the technical section.
2. `scripts/subset-turkish-fonts.py` builds the small Turkish subsets for Inter and Plus Jakarta Sans. The Newsreader Latin-ext subset covers ğ Ğ İ ş Ş ı ç ö ü, so Turkish italic already renders. A matching Newsreader subset is an optional payload win, not a correctness fix.
3. `MQ-03-TOKENS.md` points to this section for the current token rules.
4. `src/styles/global.css` still contains literal colour values in the initial `:root` block and a handful of other rules. Run `node scripts/audit-css-tokens.mjs --strict` to find them all. Each must be replaced with the matching token from `src/styles/tokens.css`. WP-04 migrated the most visible ones (hero, header, technical section, feature cards, breadcrumbs, audience images, buttons); the initial `:root` block at the top of `global.css` still holds raw hex aliases that duplicate `tokens.css` and can be removed once the build confirms `tokens.css` loads first.
5. All `11px` font-size rules in `src/styles/global.css` have been raised to `12px` per DS v2 §2. Verify no page-specific CSS files reintroduce sub-12px sizes.
6. The `--card-shadow` token in `tokens.css` was split: `--card-shadow-legacy` holds the literal value, and `--card-shadow` aliases it. `global.css` uses `var(--card-shadow-legacy)` to avoid a self-referencing fallback. Audit whether `--card-shadow-legacy` can be merged back after the home page redesign.

**Verification for every visual change.** Run `npm run check`, `npm run build`, `npm run validate:site`, `npm run test:scripts` and `npm run test:browser`. Then follow the [repeatable visual test flow](DESIGN-EXCELLENCE.md#61-repeatable-visual-test-flow-owner-decision-27-november-2026) with EN and TR screenshots at 390, 768 and 1440px.
