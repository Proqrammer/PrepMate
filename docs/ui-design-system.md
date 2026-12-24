# PrepMate design system

A short guide to the look and the shared parts of the client. The full rules with their reasons are in `CONTRACT.md`, section "Design v4";
this page is the map. Values live in the code, never here: when this page and the code differ, the code is right.

**Character.** Warm plaster paper, ink text, one blue, water in the colour of a subject. Between a rich look and bare minimalism:
few words, every feature kept, nothing that looks like "made by AI" (no gradients on text, no glow, no glass cards, no sparkles).

## Where things live

| What | File (in `client/src`) |
|---|---|
| Colours, light and dark | `styles/_theme.scss` (two maps with the same names) |
| Names for colours, type, space, corners, shadows, motion, layers | `styles/_variables.scss` |
| Shared patterns (focus ring, pill, container, water) | `styles/_mixins.scss` |
| Shared parts | `components/` |
| One feature | `sections/<Feature>/` |

Guards: `styles/theme.test.js` (both themes have the same names; text reaches 4.5:1, borders and chart marks 3:1) and
`styles/tokens.test.js` (no loose layer, font size or duration comes back; `EXIT_MS` in `utils/motion.js` equals `$duration-exit`).

## Tokens

**Colour.** No literal colours in components.

| Use | Name |
|---|---|
| Ground, card, raised card, sunken field | `$paper`, `$surface`, `$surface-raised`, `$surface-sunken` |
| Text: normal, quiet, quietest | `$text`, `$text-muted`, `$text-subtle` |
| The main thing to do now | ink: `$btn-ink-*` (`Button variant="accent"`) |
| Confirm, links, focus | blue: `$primary-*`, `$focus-ring-color` |
| **Where you are** (menus, tabs, topic list) | shallow water: `$mark` with `$mark-text` |
| **Which option is on** (filters, theme switch) | white pill: `$pick` |
| Right, careful, wrong | `$success-*`, `$warning-*`, `$danger-*`, always with an icon or a word |
| Charts | `$chart-bar`, `$chart-bar-strong`, `$chart-line`, `$chart-grid` |
| Colour of a subject | `$subject-*`, set by `data-subject` on a parent |

**Type.** Funnel Display 400 for headings, Funnel Sans for the rest. Sizes `$text-2xs` (12 px, only the bottom menu) to `$text-5xl`. Weights 400 and 500;
600 only inside running text. Lines of reading text stay near 62-70 characters.

**Space.** Steps of 4 px: `$space-1` (4) to `$space-24` (96). **Corners:** `$radius-sm` 8, `md` 12, `lg` 20, `xl` 28, `pill`.
**Shadows:** `$shadow-xs` to `$shadow-lg`; in the dark theme layers are told apart by their colour, not by shadows.

**Layers.** `$z-sticky` 20, `$z-rail` 40, `$z-bottom-nav` 45, `$z-bar` 50, `$z-popup` 60, `$z-notice` 90, `$z-skip` 100, `$z-toast` 1000.
Numbers below 10 only order the parts inside one component. Windows (`<dialog>`) and popovers are in the browser's top layer and need no number.

## Shared parts

| Part | Rule |
|---|---|
| `Button` | `accent` once per view, `primary` to confirm, `secondary` for the rest, `ghost` for quiet ones, `danger` to delete |
| `Tabs`, menus, topic list | host with `@include place-host`; the chosen one gets `$mark-text` and no background of its own |
| `SegmentedControl`, `ThemeToggle` | host with `@include glider-host`: white pill |
| `Checkbox` | the only tick box; `size` sm, md, lg; `tone="success"` for "done"; `alone` when no label surrounds it |
| `Select` | the only drop-down list |
| `Modal` | native `<dialog>`: focus stays inside and returns to the button; closing takes `$duration-exit` |
| `Toast` | waits while the pointer or the focus is on it |
| Tooltip | write `data-tip="…"` on the element; `TooltipHost` in `Root.jsx` shows it. Icon buttons use it instead of `title`. The element still needs its own name (`aria-label` or text): a tip is an extra |
| `Skeleton`, `Bone`, `PanelSkeleton` | the frame of the real thing with grey pieces, the same height as what comes |
| `Spinner` | only when the shape of what comes is not known |
| `Fold`, `MoreMenu` | rare tools: one touch away, never removed |
| `ChartFrame`, `ChartPlot` | the card around every chart about the student |
| `EmptyState`, `ErrorState`, `Callout` | nothing there, something failed, something to know |
| `CommandPalette` | quick jump, Ctrl+K; search through `utils/searchText.js` (finds "İstatistik" by "istatistik") |

## Charts

1. One measure and one hue per chart. No second axis, no legend for one series.
2. Every value can be reached with the mouse, a finger and the arrow keys (`hooks/useChartCursor`); Escape closes the tip, and the tip is read aloud.
3. The same numbers stand as a list or table in the closed row of `ChartFrame`.
4. Words and numbers use text colours, never the colour of the bar. Only the most important value is written on the chart.
5. Real data only. No data: one sentence instead of an empty chart. Few data: say so (`weekOf` compares two weeks only when both are known).
6. The arithmetic is in `utils/chart.js` and has tests.

## Motion

- Only `transform`, `translate`, `scale`, `opacity` and `clip-path`. No blur, no animated height, no endless movement except the breath of a skeleton.
- `$duration-fast` 120 ms (hover), `$duration-base` 200 ms (small changes), `$duration-slow` 320 ms (arrivals), `$duration-exit` 160 ms (what leaves is quicker).
- A movement answers something the student did: a choice, an answer, a file that arrived. A right answer gets a tick that grows, a wrong one a small shake; colour and words stay.
- With `prefers-reduced-motion` everything changes at once (`styles/global.scss`).

## Accessibility

- Contrast: text 4.5:1, borders of fields and chart marks 3:1, in both themes (tested).
- Focus: `@include focus-visible`; the ring appears at once.
- Touch: 44 px on phones. When the eye needs less, an `::after` with a negative `inset` makes the area larger.
- State never by colour alone. Pictures without meaning are `aria-hidden`.
- One `h1` per page (`PageHeader`). Loading parts are `role="status"`; answers and results are `aria-live="polite"`.
- Texts in four languages (`i18n/locales/{en,az,tr,lt}`); tests fail when a key is missing.

## Responsive

- Mobile first: `@include up(md)`; `down()` only for exceptions. Breakpoints 480, 768, 1024, 1280.
- Below 1024 px: bottom menu; from there: the sidebar.
- Check 320, 375, 425, **547**, 768, 1024, 1440, 1920: the app is often used in a narrow pane.
- Grids use `minmax(0, 1fr)`. A wide thing scrolls inside its own box, never the page.
- What loads keeps its place. While a page loads the footer is hidden (`AppLayout`), so it does not jump.

## Before a new part

1. Is there already one in `components/`? Extend it instead of making a second.
2. Used in one feature: `sections/<Feature>`; used in two: `components/`.
3. A library only when the browser cannot do it well. The reasons and the numbers are in `docs/ui-ecosystem-research.md`.
