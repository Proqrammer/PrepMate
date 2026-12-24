# UI ecosystem research (24 December 2026)

Ten UI resources were studied for PrepMate. **Outcome: no package was added.** Some movements were rebuilt by hand after the free recipes of
Transitions.dev; everything else is made with what the browser and the app already have.

Facts were read on 24 December 2026 from the official sites, the GitHub API, the licence files and npm. Stars and dates change.

## The app they had to fit

React 18.3, Vite 8, plain JavaScript, SCSS Modules with its own tokens (`docs/ui-design-system.md`), light and dark, four languages. No Tailwind,
no animation library, no chart library. The entry was 139 KB JS and 20 KB CSS (gzip).

## The ten

| Resource | Links | Licence | Needs | Alive (stars, last push, contributors shown) | Verdict |
|---|---|---|---|---|---|
| Transitions.dev | [site](https://transitions.dev), [code](https://github.com/Jakubantalik/transitions.dev) | Own: free in any product, not as a competing library; Pro paid | plain CSS | 7951, 24 Dec, 1 | **Useful for specific components** |
| Evil Charts | [site](https://evilcharts.com), [code](https://github.com/legions-developer/evilcharts) | MIT | Recharts or ECharts, motion, Tailwind 4 | 3355, 29 Oct, 13 | Optional: ideas, no code |
| Arc UI (UIArc) | [site](https://uiarc.dev), [code](https://github.com/kuratlielia/uiarc) | MIT; Pro paid | React 19, motion | 1645, 24 Dec, 1 | Optional: ideas, no code |
| beUI | [site](https://beui.dev), [code](https://github.com/starc007/ui-components) | MIT; Pro paid | Tailwind 4, motion | 2285, 24 Dec, 19 | Redundant |
| Bencho | [site](https://bencho.dev), [code](https://github.com/cabralorenzo/bencho) | MIT (not name, logo, photos) | React 19, framer-motion | 265, 19 Dec, 1 | Redundant |
| affectUI | [site](https://affectui.com), [code](https://github.com/flohoeller/affectui) | MIT; Pro paid | React 19 | 2317, 23 Dec, 1 | Redundant |
| Libraries.dev | [site](https://libraries.dev), [code](https://github.com/Jakubantalik/Libraries.dev) | MIT (plus a licence for models) | React 18+ | 5634, 24 Dec, 1 | Redundant |
| BoardUI | [site](https://boardui.com), [code](https://github.com/BoardUI/boardui) | MIT; Pro templates | React 19.2, Tailwind 4, react-aria-components | 1713, 15 Dec, 1 | Not compatible |
| HorizonX | [site](https://horizonx.so), [free pieces](https://github.com/Mdx2025/horizonx-drops) | Own; free account only personal, non-commercial | React 19, three | 9, 23 Oct | Not compatible |
| Kobra | [site](https://kobra.systems) | Free: 11 components, personal use only; source not in public repositories | Tailwind, Base UI | closed source | Not compatible |

**Names.** "Arc UI" also means a set of Lit web components (arcui.dev) and Arup's `@arc-web`; UIArc is meant here. `affectui` on npm is an unrelated
package of 2022 and `bencho` there has another maintainer: do not install them.

### Why

- **Transitions.dev** has short CSS recipes without a runtime. Taken as ideas and written again with PrepMate's tokens, without their blur and without animated height.
- **Evil Charts** would bring Recharts (about 200 KB gzip for the whole bundle, without tree shaking) for charts that need 1-2 KB as SVG and CSS. Taken over: one hue, quiet grid, a tip on every value.
- **UIArc** needs React 19 and `motion` in 134 of 140 items. Taken over: a chosen item that moves, which `Glider` did already.
- **beUI, Bencho, affectUI** offer tabs, windows, buttons and tips that exist here, fitted to four languages, two themes and the keyboard.
- **Libraries.dev**: effects (glowing borders, picture effects) that do not suit a calm study app.
- **BoardUI** needs React 19.2, Tailwind 4 and about 290 KB (whole bundle) of react-aria-components: a second design system beside the first.
- **HorizonX, Kobra**: their licences do not allow use in a public repository or a commercial service.
- **shadcn CLI, Tailwind, React 19**: not needed for anything above; each would touch every file.

## What was built

| From | Part | Changed for PrepMate |
|---|---|---|
| Transitions.dev, "Modal" | `components/Modal` closes with a movement | no blur; native `<dialog>`; a browser without `display` transitions closes at once |
| "Toast" | `components/Toast` leaves with a movement, waits for pointer and focus | no blur |
| "Tooltip" | `components/Tooltip`, one host for `data-tip` | no blur; popover in the top layer; also with the keyboard |
| "Skeleton" | `components/Skeleton` and the frames of the daily questions, cards, plan, progress, questions, notes | only opacity |
| "Success check" | `components/Checkbox`, `FileDropzone`, right answer | no blur, no drawing of the line |
| "Error shake" | wrong answer in `AnswerOptions` | shorter, with colour, icon and words |

Our own work, from the check of the app: names for layers and times, one look for "where you are", quick jump as a real combobox that finds Turkish and
Azerbaijani letters, the last seven days as a chart, all charts by keyboard and touch, one tick box instead of several.

## Integration

- No new dependency; `package.json` and `package-lock.json` did not change.
- Each rebuilt part names its recipe in a comment. No file was copied.
- Order: tokens, then shared parts, then pages. The new look of "where you are" is one commit of its own and can be taken back alone.
- Not touched: server, routes, sign-in, API calls, data.

## Results

Checked in Chrome with made-up data, before and after.

| | Before | After |
|---|---|---|
| Entry JS, gzip | 139.1 KB | 140.3 KB |
| Entry CSS, gzip | 19.6 KB | 20.1 KB |
| Subject page JS, gzip | 50.0 KB | 51.0 KB |
| Layout shift on a slow network, dashboard | 0.102 | 0.000 (phone 0.007) |
| Layout shift, today's view | 0.102 | 0.000 (phone 0.007) |
| Layout shift, notes | 0.035 | 0.000 (phone 0.000) |
| Client tests | 168 of 168 | 180 of 180 |

- Lint is clean and the production build passes. There is no type checker: the client is plain JavaScript. The server's tests were not run, because nothing on the server changed.
- 391 page views (27 pages in English at 320-1920 px; the main pages in Azerbaijani, Turkish and Lithuanian at 320, 547 and 1024; groups, quiz room, running and finished exams,
  admin, print, public pages; dark theme at 375 and 1440): no sideways scrolling, no clipped titles or buttons, no errors in the console.
- By keyboard: tabs, quick jump, charts, tick boxes, answers. Windows give the focus back. An empty form marks its field and goes there. With reduced motion windows open and close at once.
- Found and corrected on the way: the pill behind the chosen button could lie beside its word when it was measured during a movement (older than this work);
  ticking the next task of the plan lost the keyboard focus.

**Not checked:** a real phone, a real screen reader, Safari and Firefox, real course data.

**Left for later:** the search in the list of flashcards (`sections/Flashcards/CardBrowser.jsx`) does not find "İstatistik" by "istatistik"; `utils/searchText.js` would solve it.
