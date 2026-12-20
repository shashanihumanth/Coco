---
name: Coco
description: A calm, premium, keyboard-first workspace of warm paper, dark ink and a single terracotta accent.
colors:
  paper: '#F7F2E8'
  paper-raised: '#FCF9F3'
  paper-muted: '#F0E9DC'
  ink: '#231E18'
  ink-soft: '#574E43'
  ink-muted: '#6F6457'
  rule: '#DED4C3'
  terracotta: '#A84126'
  terracotta-deep: '#8C331D'
  terracotta-ink: '#FFF9F1'
  terracotta-soft: '#F3DED3'
  green: '#2E6B4E'
  green-soft: '#DEEBE1'
  red: '#B3261E'
  red-soft: '#F7DDD8'
  night: '#191512'
  night-raised: '#201B17'
  night-muted: '#14100E'
  night-detail: '#1D1815'
  night-ink: '#F4EDE2'
  night-ink-soft: '#CFC3B2'
  night-ink-muted: '#9D9180'
  night-rule: '#352E27'
  terracotta-light: '#E98D6C'
  terracotta-light-deep: '#F2A88D'
  night-terracotta-ink: '#1A120E'
  night-terracotta-soft: '#3A241C'
  night-green: '#7CC4A0'
  night-red: '#F19184'
typography:
  display:
    fontFamily: 'Instrument Serif, Georgia, serif'
    fontSize: '2.5rem'
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: '-0.02em'
  headline:
    fontFamily: 'Instrument Serif, Georgia, serif'
    fontSize: '1.75rem'
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: '-0.015em'
  display-compact:
    fontFamily: 'Instrument Serif, Georgia, serif'
    fontSize: '2rem'
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: '-0.015em'
  subhead:
    fontFamily: 'Instrument Serif, Georgia, serif'
    fontSize: '1.5rem'
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: '-0.01em'
  title:
    fontFamily: 'Instrument Sans, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.9375rem'
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: 'Instrument Sans, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.9375rem'
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: 'Instrument Sans, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontFamily: 'Instrument Sans, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.8125rem'
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: 'Instrument Sans, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: '0.01em'
  keycap:
    fontFamily: 'Instrument Sans, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.6875rem'
    fontWeight: 600
    lineHeight: 1
rounded:
  xs: '5px'
  sm: '8px'
  md: '12px'
  lg: '18px'
  pill: '999px'
spacing:
  '2xs': '4px'
  xs: '8px'
  sm: '12px'
  md: '16px'
  lg: '24px'
  xl: '32px'
  '2xl': '48px'
  '3xl': '64px'
components:
  button-primary:
    backgroundColor: '{colors.terracotta}'
    textColor: '{colors.terracotta-ink}'
    rounded: '{rounded.sm}'
    padding: '10px 16px'
    typography: '{typography.title}'
    height: '40px'
  button-primary-hover:
    backgroundColor: '{colors.terracotta-deep}'
  button-ghost:
    backgroundColor: 'transparent'
    textColor: '{colors.ink-soft}'
    rounded: '{rounded.sm}'
    padding: '8px 12px'
    height: '36px'
  nav-item:
    backgroundColor: 'transparent'
    textColor: '{colors.ink-soft}'
    rounded: '{rounded.sm}'
    padding: '10px 12px'
    height: '40px'
  nav-item-active:
    backgroundColor: '{colors.terracotta-soft}'
    textColor: '{colors.terracotta-deep}'
    rounded: '{rounded.sm}'
  keycap:
    backgroundColor: '{colors.paper-raised}'
    textColor: '{colors.ink-soft}'
    rounded: '{rounded.xs}'
    padding: '4px 7px'
    typography: '{typography.keycap}'
    height: '24px'
---

# Design System: Coco

## Overview

**Creative North Star: "The Warm Paper Desk"**

Coco is the quiet surface of a desk cleared for thinking: warm paper, dark ink, one terracotta pencil, and nothing competing for attention. Screens are layered paper — a muted sidebar, a bright working sheet, a softly recessed detail panel — separated by hairline rules rather than heavy cards. The mood is calm, precise, tactile and premium, never decorative or gamified.

Instrument Serif appears only in display moments — view titles, empty states, the Coco wordmark — where it reads like a considered heading on paper. Everything the owner types, clicks or reads as interface is Instrument Sans, set compactly with generous line height. Colour does real work: terracotta marks the current place and primary action, green confirms completion, red names Overdue or destructive states. Everything else stays in the warm neutral ink range.

The physical scene is a single person at a desk, in daylight or at night, with the app open beside their work. Light follows the OS theme: warm daylight paper during the day, warm espresso-and-lamplight paper after dark. The first viewport must prove the product's mechanism immediately — a clear Inbox, a one-line capture prompt, and keyboard hints that make the whole app feel one keystroke away.

**Key Characteristics:**

- Layered warm paper surfaces with hairline rules; depth comes from tone first, soft shadow second.
- Instrument Serif for display moments, Instrument Sans for every control and reading block.
- One terracotta accent, semantic green and red, and neutral ink for everything else.
- 44px Task rows, 248px sidebar, 400px detail panel, 360px usable width.
- Keyboard-first with a visible, high-contrast focus ring on every interactive element.
- 150–200ms ease-out micro-motion that collapses under `prefers-reduced-motion`.

## Colors

A restrained warm neutral system with one terracotta accent and two semantic colours; every text pair meets WCAG 2.2 AA.

### Primary

- **Terracotta** (#A84126): current navigation place, primary action, links, icons that name the active location. On dark surfaces it becomes **Terracotta Light** (#E98D6C).
- **Terracotta Deep** (#8C331D): hover and pressed state for terracotta controls on light paper; **Terracotta Soft** (#F3DED3) is the selected-navigation tint.

### Neutral

- **Paper** (#F7F2E8): the working sheet behind content; **Paper Raised** (#FCF9F3) lifts keycaps, inputs and popovers; **Paper Muted** (#F0E9DC) is the sidebar and detail panel ground.
- **Ink** (#231E18): primary text; **Ink Soft** (#574E43): secondary text and icons; **Ink Muted** (#6F6457): hints and metadata.
- **Rule** (#DED4C3): hairline separators and passive borders. Interactive boundaries use Ink Muted at 3:1 or stronger.
- Dark theme swaps to **Night** (#191512), **Night Raised** (#201B17), **Night Muted** (#14100E), **Night Detail** (#1D1815), **Night Ink** (#F4EDE2), **Night Ink Soft** (#CFC3B2), **Night Ink Muted** (#9D9180) and **Night Rule** (#352E27).

### Semantic

- **Green** (#2E6B4E, dark #7CC4A0): completion confirmation and completed states; **Green Soft** (#DEEBE1) for subtle fills.
- **Red** (#B3261E, dark #F19184): Overdue and destructive states; **Red Soft** (#F7DDD8) for subtle fills.

**The One Accent Rule.** Terracotta is reserved for the current place, primary actions and active icons; it never becomes a background wash or decoration.

**The Ink Pair Rule.** Body and placeholder text always pairs a Paper/Night neutral with Ink/Ink Soft/Ink Muted from the same theme, at 4.5:1 or better; semantic colours are never used for body copy.

## Typography

**Display Fonts:** Instrument Serif (self-hosted, regular and italic) for view titles, empty-state headings and the wordmark. It carries warmth and editorial confidence without becoming loud.

**Body / Label Fonts:** Instrument Sans (self-hosted variable, 400–700) for all UI text, labels, keycaps and controls. Body sits at 0.9375rem/1.5; labels at 0.75rem/1.3 with 600 weight.

### Hierarchy

- **Display** (400, 2.5rem, 1.05, -0.02em): the single main view title and large empty-state statements; never more than one per screen.
- **Display Compact** (400, 2rem, 1.1, -0.015em): empty-state headings on desktop and the Coco wordmark.
- **Headline** (400, 1.75rem, 1.15, -0.015em): empty-state headings and panel headings.
- **Subhead** (400, 1.5rem, 1.15, -0.01em): quiet placeholder headings in the detail panel.
- **Title** (600, 0.9375rem, 1.35): Task titles, navigation item names and button labels.
- **Body** (400, 0.9375rem, 1.5): supporting copy, empty-state guidance and detail text, measured to 65–75ch.
- **Body Small** (400, 0.875rem, 1.5): detail-panel guidance, skip link and secondary copy.
- **Caption** (400, 0.8125rem, 1.4): shortcut hints, empty sidebar section notes and secondary metadata.
- **Label** (600, 0.75rem, 1.3, 0.01em): sidebar section labels, metadata and field labels.
- **Keycap** (600, 0.6875rem, 1): keyboard shortcut hints in small bordered keycaps, including the sidebar Search hint.

## Layout

A three-pane application shell fills the viewport: a 248px sidebar, a flexible working column, and a 400px detail panel. The working column centers its content up to 720px with 24px side padding (16px at narrow widths). Sidebar and detail panel separate from the sheet with a 1px Rule hairline, never a heavy border.

Breakpoints:

- **Desktop** (≥1024px): all three panes visible; sidebar 248px, detail panel 400px.
- **Tablet** (768–1023px): sidebar plus working column; the detail panel is an overlay/full-height sheet opened on selection.
- **Narrow** (<768px): the sidebar becomes an off-canvas drawer opened from a header button; the detail panel becomes full-screen; everything stays usable down to 360px with no horizontal scroll.

Spacing follows a 4px base rhythm: 4, 8, 12, 16, 24, 32, 48, 64px. Groups are tight, sections generous, and there is always more space above a heading than below it. Task rows are 44px tall. Touch targets are at least 36×36px on narrow screens.

## Elevation & Depth

Depth is mostly tonal: muted panes sit below the paper sheet, raised surfaces sit above it. Shadows are soft, warm-tinted and offset, used only for elements that genuinely lift — the off-canvas drawer, keycaps and the empty-state paper card.

**Shadow Vocabulary**

- **Keycap** (`0 1px 0 rgba(35, 30, 24, 0.12)`): the slight physical lift of a keyboard key.
- **Drawer** (`0 18px 48px -18px rgba(20, 15, 10, 0.45), 0 2px 8px rgba(20, 15, 10, 0.12)`): the off-canvas sidebar at narrow widths.
- **Paper** (`0 1px 2px rgba(35, 30, 24, 0.05), 0 16px 40px -24px rgba(35, 30, 24, 0.28)`): the empty-state's quiet focal card.

No glass, blur decoration, gradient text or coloured glow halos.

## Shapes

Corners are gently rounded and restrained: 5px for keycaps and small tags, 8px for navigation items, buttons and inputs, 12px for the empty-state card, 18px for larger containers, and pill only for counts or status dots. Borders are 1px hairlines in Rule; interactive controls show a visible boundary at 3:1 contrast or stronger. Focus rings are 2px Terracotta (Terracotta Light in dark mode) with a 2px offset in the surrounding paper colour.

## Components

**Buttons.** Primary buttons use Terracotta fill with Terracotta Ink text, 8px radius, 10px×16px padding, 40px height, and 600-weight Instrument Sans; hover deepens to Terracotta Deep, focus shows the 2px offset ring. Ghost buttons are transparent with Ink Soft text and an 8px radius. Disabled controls drop to Ink Muted with 60% opacity and `cursor: not-allowed`.

**Navigation.** Sidebar items are 40px rows with a 20px Lucide icon, a 12px gap and an 8px radius. Resting text is Ink Soft; hover tints with Paper Muted and darkens text to Ink. The active item uses Terracotta Soft fill, Terracotta Deep text and a Terracotta icon, plus `aria-current="page"`. Section labels are uppercase-free 0.75rem/600 labels in Ink Muted.

**Keycaps.** Keyboard hints are small raised Paper Raised chips with a 1px Rule border, 5px radius, 4px×7px padding, 11px/600 text in Ink Soft and the Keycap shadow. They never wrap away from their label on narrow screens.

**Empty state.** Centered in the working column, the empty state pairs a quiet authored paper illustration (the coconut mark / stacked sheets) with an Instrument Serif headline, one or two lines of guidance, and a row of keycap hints. It sits on a Paper Raised card with 1px Rule border, 12px radius, 24–32px padding and the Paper shadow, never a generic icon-in-a-circle.

**Shell panes.** The sidebar is Paper Muted with a right hairline; the detail panel is Paper Muted with a left hairline and an Ink Serif heading when a Task is selected; the working sheet is Paper. On narrow screens the off-canvas drawer casts the Drawer shadow over a translucent Ink scrim.

**Capture prompt.** A concise sentence in the empty state names the action ("Press n to capture a Task") and the surrounding hints show `n`, `/` and `?` exactly as they appear in the app's shortcut system.

## Do's and Don'ts

### Do:

- **Do** keep surfaces in the Paper/Night neutral families and reserve Terracotta (#A84126 / #E98D6C) for active place, primary action and active icons.
- **Do** use Instrument Serif only at display and headline sizes, and Instrument Sans for every control, label and body passage.
- **Do** keep the 248px sidebar, 400px detail panel and 44px Task row measurements on desktop, and collapse to off-canvas/narrow behavior below 768px.
- **Do** draw every motion from 150–200ms ease-out (`cubic-bezier(0.22, 1, 0.36, 1)`) and disable it under `prefers-reduced-motion`.
- **Do** show a 2px focus ring with 2px offset on every interactive element and label landmarks, navigation and icon-only controls for screen readers.
- **Do** use Lucide icons at 20px/1.5 stroke for controls and the authored coconut SVG mark for brand.

### Don't:

- **Don't** use gradients, glassmorphism, neon glows, hard offset shadows or decorative background washes.
- **Don't** use monospace for general UI copy; keycaps use Instrument Sans, never a code costume.
- **Don't** use emoji or Unicode glyphs as icons, or place a coloured bar down one side of a rounded box.
- **Don't** let body text fall below 4.5:1 contrast, or use semantic green/red for non-semantic copy.
- **Don't** stack cards inside cards or add a kicker/eyebrow above page headings.
