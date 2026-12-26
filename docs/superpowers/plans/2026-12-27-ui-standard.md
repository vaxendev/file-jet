# UI Standard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every FileJet screen the same corner radii, box padding, sidebar and control sizes, and add a script that stops radius drift.

**Architecture:** Five tokens and four shared utilities live in `app/assets/css/tailwind.css`; every other file consumes them. Files, folders and notes share one frame (`DetailsWorkspace`) and one card (`DetailsInfoCard`). A dependency-free guard script is the worklist for each task and joins `check:style` at the end.

**Tech Stack:** Nuxt 4, Vue 3, Tailwind CSS 4.3, Nuxt UI 4.12, Node ESM, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-27-ui-standard-design.md`

**Order:** Task 1 first. Tasks 2 to 6 start from Task 1's commit, touch disjoint files, and can run in parallel worktrees. Task 7 runs after all are merged.

## Global Constraints

- Follow `AGENTS.md`. The owner overrides its "preserve sizes/design" rules for corner radius, box padding, sidebar and control sizes only.
- Unchanged: colours, themes, fonts, copy, locale keys, routes, API, data, page gaps, max-widths, grid column counts, avatar sizes, pill tags, permissions, accessibility behaviour. No new dependencies.
- Radii: panel 16px, control 12px, small 8px. Keep `--ui-radius: 0.5rem`.
- Allowed classes: `rounded-panel`, `rounded-control`, `rounded-small`, `rounded-full`, `rounded-none`, `rounded-[inherit]`, and their side/corner forms such as `rounded-t-panel`.
- Allowed CSS radius parts: `var(--radius-panel)`, `var(--radius-control)`, `var(--radius-small)`, `0`, `50%`, `999px`, `9999px`, `inherit`.
- Do not edit a file owned by another task. Do not run dev, database or maintenance commands; `check-ui-standard.mjs` and `check-code-style.mjs` are the exceptions. Typecheck and build run only in Task 7.
- Do not hand-edit or commit `shared/generated/messageCatalog.ts` or `public/filejet-offline/locales/`.

### Mapping rules (used by Tasks 2 to 6)

Choose by the element's role, never by its old class name.

| Element | Target |
|---|---|
| Card, section box, table box, dialog, popover, menu, toast, notice, alert box, empty-state box | `rounded-panel` |
| Button, input, select, textarea, tab track, menu/nav item, badge, box nested in a box, media in a panel, icon tile over 36px | `rounded-control` |
| Checkbox, item inside a control-radius track, media in a tight card, inline rename field, icon tile of 36px or less | `rounded-small` |
| Progress bar and its fill | `rounded-full` |
| Button or input height `h-9/10/11`, `min-h-8/9/10/11`, or fixed by `py-*` | `h-control` or `min-h-control`; drop the matching `max-mobile:h-11 pointer-coarse:h-11` pair |
| Standalone icon button | `size-control` |
| Icon button inside a row or card, including a dialog's close button | `size-8` |
| Box padding below 16px | `p-4`; a single-line bar may use `px-4 py-3` |
| `max-phone:`/`max-mobile:` override that takes a box below 16px | remove it, or use `p-4` when the base is larger |

- Padding rules apply to boxes, not to the inside of buttons, inputs, badges or menu items. A menu's text inset counts track padding plus item padding.
- When a control gets the token height, reduce vertical padding to `py-2` or less so content does not push it taller. Links styled as buttons need `inline-flex items-center`.
- `textarea` heights stay.
- **Nuxt UI trap:** its class merger does not recognise our names, so `rounded-control` and `rounded-lg` both stay in the class list and stylesheet order decides. `UButton` and `UInput` are already 12px: give them no radius class. Where a component's own class must lose, use the important form, for example `rounded-control!`.
- **Layer trap:** `responsive.css`, `details-mobile.css`, `account-menu.css`, `notifications.css`, `themes.css` and `inbox.css` are unlayered, so they beat utilities. A class change with no visible effect usually has a rule there; its owner is listed below.

### Checks at the end of every task

```bash
node maintenance/check-ui-standard.mjs <this task's files, quoted>   # exit 0
npm run check:style                                                  # exit 0
npm test                                                             # 0 failures
git diff --stat                                                      # only this task's files
```

## Review Focus

1. A 1100px-wide or touch screen: controls must be 44px, not 40px. Pinned by Task 1's token test.
2. Phone drawer: no second border, corner or padding around the sidebar, for users and admins. Pinned by Task 2's shell test.
3. File rename in progress: arrow keys must move tabs without the filename field taking focus, and tabs must stay locked while saving. The key logic is pinned by Task 3's tab test; focus and locking by its manual check.
4. A radius hidden in a multi-line class, a script string or a `border-*-radius` longhand must be reported. Pinned by Task 1's guard tests.
5. 320px width with German or Turkish labels: pagination, filters and dashboard cards must not overflow. Checked visually in Task 7; a node test cannot measure it.

---

### Task 1: Tokens, shared utilities and guard

**Files:**
- Modify: `app/assets/css/tailwind.css`
- Create: `maintenance/check-ui-standard.mjs`
- Test: `tests/ui-standard.test.mjs`

**Interfaces:**
- Produces utilities: `rounded-{panel,control,small}`, `w-sidebar`, `h-control`, `min-h-control`, `size-control`, `sidebar-panel`, `sidebar-item`, `control-track`, `control-track-item`
- Produces: `findUiViolations(filePath: string, source: string, exceptions?: { file, source, reason }[]): { file, line, value, reason }[]`

- [ ] **Step 1: Write failing guard tests** in `tests/ui-standard.test.mjs`, importing `findUiViolations` directly. Expected `value`s in order:

| Test name | File and source | Values |
|---|---|---|
| reports scale and arbitrary classes | `a.vue`, `<template><div class="max-phone:rounded-xl !rounded-md hover:rounded-t-3xl rounded-[10px] rounded-lg! rounded" /></template>` | `rounded-xl`, `rounded-md`, `rounded-t-3xl`, `rounded-[10px]`, `rounded-lg`, `rounded` |
| accepts the vocabulary | `a.vue`, class `rounded-panel rounded-t-panel max-phone:rounded-control rounded-small! rounded-full rounded-br-none rounded-[inherit]` | none |
| reports the right line in multi-line classes and scripts | `a.vue` with `rounded-xl` on the third line of a class, and `'rounded-2xl p-3'` in a script string and in a `:class` ternary | each with its exact line |
| reports @apply | `a.css`, `.a { @apply border rounded-lg; }` | `rounded-lg` |
| reports CSS radii | `a.css`, `border-radius: 12px`, `border-radius: 1rem 1rem 0 0`, `border-top-left-radius: 4px`, `border-end-end-radius: 1rem` | the four declaration values |
| accepts CSS tokens | `a.css`, `var(--radius-panel) var(--radius-panel) 0 0`, `50%`, `999px`, `inherit`, `0 !important` | none |
| reports inline and script styles | `a.vue`, `style="border-radius: 10px"`, `{ borderRadius: '10px' }`, class `[border-radius:10px]` | `10px` three times |
| ignores other uses of the word | `a.vue`: `material-symbols:delete-rounded`, `solar:users-group-rounded-linear`, `solar:rounded-magnifer-linear`, `const rounded = Math.round(1)`, `localize('Use rounded numbers')`, `--radius-panel: 1rem` | none |
| ignores comments but keeps line numbers | `<!-- rounded-xl -->`, `/* border-radius: 4px */`, `// 'rounded-xl'`, then a real violation; also `accept="image/*"` before a violation | only the real violations, correct lines |
| honours exceptions | matching `file` and `source` equal to the trimmed offending line | none; a different file still reports |

- [ ] **Step 2: Write failing token tests** in the same file, reading `tailwind.css` as text: `@theme static` contains the five declarations with the spec's exact values; the media query `(max-width: 1100px), (pointer: coarse)` sets `--spacing-control: 2.75rem` on `:root`; `--ui-radius: 0.5rem` is present.
- [ ] **Step 3: Run** `node --test tests/ui-standard.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 4: Write the guard.** Algorithm:
  1. Blank comments with spaces, keeping newlines: `<!-- -->`; `/* */` only when not preceded by a word character, quote or `*` (protects `image/*`); `//` only at line start or after whitespace, and never in CSS.
  2. Scan the whole text for `border-radius`, the physical and logical `border-*-*-radius` longhands, and `borderRadius`, each followed by `:`. Strip `!important`, split the value on whitespace and `/`, and report the declaration value if any part is not allowed.
  3. Collect class regions: static `class`, `*-class` and `ui` attributes; string literals inside bound attributes and scripts; `@apply` statements. Split on whitespace, drop variants (split on `:` outside brackets) and leading or trailing `!`.
  4. Report a token that is bare `rounded` or starts with `rounded-` and is not in the allowed list. Skip tokens whose first segment is `solar` or `material-symbols`. Outside class attributes and `@apply`, report bare `rounded` only if the string is exactly `rounded` or another token in it contains `-`, `:` or `[`.
  - The CLI accepts file or directory arguments. Defaults: `app`, `public/filejet-offline`, `public/offline-notes.html`. Extensions: vue, css, ts, js, html. It loads `.code-style-exceptions.json`, prints `file:line: value: reason`, sets `process.exitCode = 1` on violations, otherwise prints the checked count. Report messages are Turkish, like the existing checker.
  - Run the CLI only when the file is the entry point (`process.argv[1]` equals `fileURLToPath(import.meta.url)`), so importing it in tests scans nothing.
- [ ] **Step 5: Edit `tailwind.css`.** Move `--radius-panel` out of `@theme` into:

```css
@theme static {
    --radius-panel: 1rem;
    --radius-control: 0.75rem;
    --radius-small: 0.5rem;
    --spacing-sidebar: 16rem;
    --spacing-control: 2.5rem;
}

@media (max-width: 1100px), (pointer: coarse) {
    :root {
        --spacing-control: 2.75rem;
    }
}
```

`static` is required: `inbox.css` and scoped styles compile separately, and Tailwind drops tokens it does not see used. Tailwind 4.3.3 was checked to emit all these utilities as `var()` references, so the override works.

```css
@utility sidebar-panel {
    @apply flex h-full min-h-0 w-sidebar shrink-0 flex-col gap-5 overflow-hidden;
    @apply rounded-panel border border-divider bg-surface p-4;
}

@utility sidebar-item {
    @apply flex min-h-control w-full cursor-pointer items-center justify-start gap-2.5 rounded-control px-3;
    @apply text-left text-sm font-medium text-content no-underline transition-colors;
    @apply hover:bg-control hover:text-foreground;
    @apply aria-[current=page]:bg-accent/12 aria-[current=page]:text-accent;
    @apply aria-[current=page]:hover:bg-accent/16 aria-[current=page]:hover:text-accent;
    @apply focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent;
    @apply disabled:cursor-not-allowed disabled:opacity-50;
}

/* Track and items together equal one control height. */
@utility control-track {
    @apply rounded-control p-0.75;
    min-height: var(--spacing-control);
}

@utility control-track-item {
    @apply relative rounded-small;
    min-height: calc(var(--spacing-control) - 0.5rem);

    @media (max-width: 1100px), (pointer: coarse) {
        &::before {
            position: absolute;
            inset: -0.25rem -1px;
            content: '';
        }
    }
}
```

`control-track` assumes a 1px border from its consumer: 32 + 6 + 2 = 40px, and 36 + 6 + 2 = 44px on touch. The pseudo-element covers the track's padding and border, so each item keeps a 44px-high hit area. A track needs an item gap of at least 2px and must not clip its items.

  Existing rules: base buttons and fields `rounded-control`; base checkbox and `file-checkbox` `rounded-small`; `:where(dialog, …)` `rounded-panel`; `grid-name-input` `rounded-small`.
- [ ] **Step 6: Run the checks** with `app/assets/css/tailwind.css` as the file. The full guard scan still fails here; that is the worklist.
- [ ] **Step 7: Commit** `Add UI standard tokens and radius guard`.

---

### Task 2: Shell, navigation, header and drawers

**Files:**
- Modify: `app/assets/css/responsive.css`, `app/assets/css/account-menu.css`, `app/assets/css/notifications.css`
- Modify: `app/components/layout/Sidebar.vue`, `app/components/layout/HeaderBar.vue`, `app/components/admin/AdminNavigation.vue`, `app/layouts/admin.vue`
- Test: `tests/ui-shell.test.mjs`

`AccountMenu.vue`, `NotificationCenter.vue` and `layouts/user.vue` get their look from these CSS files and need no edit.

**Interfaces:**
- Consumes: `sidebar-panel`, `sidebar-item`, `size-control` from Task 1.
- Produces: `.navigation-dialog`, `.navigation-sheet`, `.navigation-close`, now shared by both layouts.

- [ ] **Step 1: Write failing source tests** in `tests/ui-shell.test.mjs`:
  - `Sidebar.vue` has no `isDashboard`; `HeaderBar.vue` has no `'/home'`.
  - `Sidebar.vue` and `AdminNavigation.vue` both contain `sidebar-panel` and `sidebar-item`.
  - Both layouts contain `navigation-dialog` and `navigation-sheet`; `admin.vue` has no `admin-navigation-dialog`.
  - The `.navigation-sheet .sidebar-panel` rule in `responsive.css` sets `border: 0` and `border-radius: 0`; `.navigation-sheet` has `width: min(20rem, calc(100vw - 3rem))`.
- [ ] **Step 2: Run** `node --test tests/ui-shell.test.mjs`. Expected: FAIL.
- [ ] **Step 3: `Sidebar.vue`.** Root becomes `sidebar-panel`. Remove `isDashboard` and `navigationClasses`. Replace the navigation `UButton` with `NuxtLink class="sidebar-item"` containing a 20px `Icon` and a truncating label; keep `:aria-current` and the active icon. Both sidebars then render the same element, with no Nuxt UI variants in between. Logo link: `rounded-control`.
- [ ] **Step 4: `AdminNavigation.vue`.** Root becomes `sidebar-panel`; delete `.admin-nav-link` and the scoped style. All three links, "Back to workspace" and "Log out" use `sidebar-item` (log out keeps `text-danger!`). `nav` gets `flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto`; the group label uses the user sidebar's `menu-title` classes; footer `border-t border-divider pt-3`. Remove the trailing arrow on the active item. Shield tile (36px): `rounded-small`. Links, labels and logout logic stay.
- [ ] **Step 5: `layouts/admin.vue`.**
  - Shell: `flex h-dvh min-h-0 gap-5 bg-canvas p-5 max-laptop:gap-0 max-laptop:p-3 max-mobile:p-2`, keeping `admin-shell text-foreground`.
  - Desktop `aside`: only `min-h-0 shrink-0 max-laptop:hidden`; keep its label.
  - Main column: add `gap-3`. Header: `flex h-16 shrink-0 items-center justify-between gap-3 rounded-panel border border-divider bg-surface px-4`.
  - `main` drops `p-8 max-mobile:p-4`, because the shell now supplies the outer margin as in the user layout.
  - Dialog: classes `navigation-dialog` > `navigation-sheet`, close button `navigation-close`. Keep every handler and aria attribute, including the label `onNavigationClick` matches. Delete the scoped dialog CSS.
  - `admin-header-button`: `size-control rounded-control`. "Admin console" badge: `rounded-control`.
- [ ] **Step 6: `HeaderBar.vue`.** `rounded-panel` always; remove the route check on the header (keep `route` for `isFileDetails`). Menu button `size-control`.
- [ ] **Step 7: `responsive.css`.**
  - `.navigation-sheet`: `width: min(20rem, calc(100vw - 3rem))`; padding is the safe-area insets only; `background: var(--color-surface)`; right border `1px solid var(--color-divider)`.
  - `.navigation-sheet .sidebar-panel`: `width: 100%; border: 0; border-radius: 0`. Rename the remaining `.sidebar-area` selectors to `.sidebar-panel`.
  - `.navigation-close`: token width and height; `top: calc(env(safe-area-inset-top) + 1rem)`; `right: 1rem`. `.navigation-sheet .logo-area` max-width: `calc(100% - 3.5rem)`.
  - Apply both `.user-layout` padding rules to `:is(.user-layout, .admin-shell)`.
  - `.header-bar` at 600px: `padding-inline: 1rem`.
  - Delete the 600px `padding`, `gap` and `border-radius` of `.items-grid .file-card`, the `border-radius` of `.items-grid .file-preview`, and the `.file-information`, `.folder-heading`, `.preview-heading` paddings of 0.75rem. Tasks 3, 4 and 6 set the final values in the components.
  - Mobile table row: panel radius; its first thumbnail: control radius; `.shared-table` input: control radius. `.mobile-item-table .file-table-cell`: padding `0.5rem 1rem`.
  - `.filter-btn`: no own height, `control-track-item` supplies it; `padding-block: 0.25rem` in the 800px rule. At 1100px or on touch `.item-filters` wraps with `row-gap: 0.5rem` instead of scrolling, so hit areas are neither clipped nor overlapping.
  - `.page-button`: at 600px only `min-width: 2rem; flex-shrink: 1`; delete the `~ .pagination .page-button` size and radius rule. `Pagination.vue` supplies the token size.
  - Touch block: replace `2.75rem` with `var(--spacing-control)`, add `.trash-icon-button` and `.dismiss-button` to the icon-button list, and remove `.detail-tabs button` from the menu-item list because the track supplies its height.
  - `.toast--trash-inline` at 500px: `padding-inline: 1rem`.
- [ ] **Step 8: `account-menu.css`.** Popover: panel. Trigger, menu item, storage box, normal and large avatar: control; header avatar: small. Storage box padding `1rem`. Header trigger `min-height: var(--spacing-control)`. Avatar sizes stay.
- [ ] **Step 9: `notifications.css`.** Panel: panel radius. Theme shortcut and trigger: control radius and token size, also in the 1100px rule. Tab track: `control-track`. Tab buttons: `control-track-item`, no own height or radius. Icon button: `2rem`, control radius. Count badge and empty-state tile: control. Entry icon (36px): small. Touch paddings: heading and entry `1rem`.
- [ ] **Step 10: Run the shell tests and the task checks.** Expected: PASS.
- [ ] **Step 11: Commit** `Unify sidebars, headers and mobile drawers`.

---

### Task 3: Details pages and side cards

**Files:**
- Create: `app/components/ui/DetailsInfoCard.vue`, `app/utils/detailTabs.ts`
- Modify: `app/assets/css/details-mobile.css`
- Modify: `app/components/ui/DetailsWorkspace.vue`, `app/pages/(user)/files/[id].vue`, `app/pages/(user)/folders/[folderId].vue`, `app/pages/(user)/notes/[noteId].vue`
- Modify in `app/components/ui/`: `FileScanPanel.vue`, `FileVersionHistory.vue`, `NoteVersionHistory.vue`, `OfflineNoteButton.vue`, `ItemTagsEditor.vue`, `MarkdownContent.vue`, `MarkdownEditor.vue`, `ImageViewer.vue`, `ShareBox.vue`, `ShareQrCode.vue`, `ShareStatistics.vue`
- Delete: `app/components/ui/DetailsPanel.vue` (nothing imports it; confirm with `grep -rn "DetailsPanel" app` first)
- Test: `tests/ui-details.test.mjs`

**Interfaces:**
- Consumes: `control-track`, `control-track-item` and tokens from Task 1.
- Produces:

```ts
// app/utils/detailTabs.ts
export const detailTabs = ['details', 'edit', 'share'] as const
export type DetailTab = (typeof detailTabs)[number]
export function nextDetailTab(current: DetailTab, key: string): DetailTab | null

// DetailsInfoCard.vue; model: activeTab (DetailTab)
type DetailAction = 'download' | 'favorite' | 'rename' | 'delete'
interface DetailsInfoCardProps {
    title: string
    summary: string
    itemId: string
    itemType: 'file' | 'folder' | 'note'
    metadata: { label: string; value: string | number | null }[]
    share: ShareState
    tags?: string[]
    isFavorite: boolean
    busy: boolean
    disabledActions?: Partial<Record<DetailAction | 'tabs', boolean>> // a missing key falls back to busy
    pendingActions?: Partial<Record<DetailAction, boolean>>           // is-busy class, "Downloading..." label
    backLabel?: string                                                // default $msg('Back')
    deleteLabel?: string                                              // default $msg('Delete')
    selectTab?: (tab: DetailTab) => void | Promise<void>              // default: set the model
}
// emits: back, download, favorite, rename, delete, shareChanged [ShareState], tagsChanged [string[]]
// slot: edit
```

`DetailsWorkspace` takes the same props and model, forwards them and the emits, and adds the emit `scan`. Its slots stay `default`, `mobile-actions`, `edit`, `extra`. It exposes `openDetails(): Promise<void>` (existing) and `openPanel(): Promise<void>` (opens the sheet at 1100px or below, then awaits `nextTick`, without changing the tab).

**Split:** `DetailsInfoCard` owns the `.file-information` section: heading, actions, tabs and the three tab panels, including `ItemTagsEditor` and `ShareBox`. `DetailsWorkspace` owns the page grid, mobile bar, preview panel, side sheet and `extra` slot.

- [ ] **Step 1: Write failing tests** in `tests/ui-details.test.mjs`:
  - Through `loadSource('app/utils/detailTabs.ts')`: `nextDetailTab('details', 'ArrowRight') === 'edit'`, `('share', 'ArrowRight') === 'details'`, `('details', 'ArrowLeft') === 'share'`, `('edit', 'Home') === 'details'`, `('edit', 'End') === 'share'`, `('edit', 'Enter') === null`.
  - Source checks: all three pages contain `<DetailsWorkspace`; `file-information` and `file-actions` occur only in `DetailsInfoCard.vue` among `.vue` files; `DetailsPanel.vue` does not exist.
- [ ] **Step 2: Run** `node --test tests/ui-details.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Create `detailTabs.ts` and `DetailsInfoCard.vue`** from the current workspace card.
  - Box `rounded-panel p-4` with no phone override. Close button `size-8 rounded-control`.
  - Action grid `grid-cols-[minmax(0,1fr)_repeat(3,var(--spacing-control))]`; buttons `min-h-control rounded-control`, icon buttons `w-full`; keep the phone layout (three columns, download full width).
  - Tabs: `control-track grid grid-cols-3 gap-1 border border-divider bg-input`, buttons `control-track-item`. Use the file page's `$msg('Details' | 'Edit' | 'Share')`; the workspace currently prints untranslated English labels.
  - Metadata list `rounded-control`; rows `px-4 py-2`; no phone override.
  - Give the icon buttons the file page's titles (`Add to favorites` / `Remove from favorites`, `Rename`) plus the two label props. All keys exist.
  - Tab ids stay `${itemType}-${tab}-tab` and `-panel`. Click runs `selectTab`. The key handler returns when tabs are disabled, else prevents default, awaits `selectTab`, then `nextTick`, then focuses the tab button.
- [ ] **Step 4: Reduce `DetailsWorkspace.vue`** to the frame. `selectMobileTab` awaits the same `selectTab`, then `nextTick`, then keeps the existing note-edit exception. Preview card: `rounded-panel`. Keep the sync watcher (edit to details closes the sheet) and the folder `onMounted` rule.
- [ ] **Step 5: Move `files/[id].vue` onto `DetailsWorkspace`.** Delete its frame, card, `handleTabKeydown`, `selectMobileTab`, `mobilePanelOpen`, its sheet watcher and `.detail-tab`.
  - `summary`: size, then ` · ` and `formatDateTime(created_at)` when present.
  - `busy`: `isDeleting || isSavingRename || isDownloading || isUpdatingFavorite`.
  - `disabledActions`: download `isDownloading || isDeleting || isSavingRename`; favorite `isUpdatingFavorite || isDeleting || isSavingRename`; rename and delete `isDeleting || isSavingRename`; tabs `isSavingRename`.
  - `pendingActions`: download, favorite, delete from their three flags. `backLabel`: `$msg('Back to {p0}', { p0: returnPage.name })`. `deleteLabel`: `$msg('Delete file')`.
  - `:select-tab="selectTab"`: the existing function, so choosing Edit still runs `startRename`. `@rename="startRename"`, `@scan="scanFromMenu"`, `@share-changed="handleShareChanged"`.
  - `showVirusProtection`: await `workspace.openPanel()`, then scroll. `scanFromMenu`: await `workspace.openDetails()`, scroll, then scan.
  - Default slot: the preview, `p-5 max-phone:p-4`, then `ImageEditDialog`. Do not put the dialog in `extra`; that sheet is `display: none` on phones. The page must keep one root element.
  - `edit` slot: rename form and copy button. `extra` slot: `FileScanPanel`, and `FileVersionHistory` with `v-show="activeTab !== 'share'"`.
  - Rename group `rounded-control`, its input `h-control rounded-none`. PDF and video `rounded-control`.
- [ ] **Step 6: Folder and note pages.** Edit inputs `h-control px-3`; form buttons `min-h-control px-3 py-2`. Note reader and editor: `max-phone:p-4`. Folder parent link: add `max-phone:px-4`. Drop overlay: `rounded-control`. "Unable to load" blocks on all three pages: `rounded-panel border border-divider bg-surface p-6`.
- [ ] **Step 7: Side cards.** `FileScanPanel`, `FileVersionHistory`, `NoteVersionHistory`, `OfflineNoteButton`, standalone `ItemTagsEditor` and `ShareBox`: `rounded-panel p-4`. Others:
  - `ShareStatistics` boxes: `rounded-control p-4`. `ShareQrCode` figure: `rounded-control`, image `rounded-small`, buttons `min-h-control`.
  - `ShareBox`: fields `h-control`, copy button `size-control`, buttons `min-h-control`, checkbox `rounded-small`.
  - `ItemTagsEditor`: tag `rounded-control`, remove button `rounded-small`.
  - Note version dialog: `rounded-panel`, content `max-phone:p-4`; diff and textarea `rounded-control p-4`.
  - `MarkdownEditor`: mode switch `control-track` with `control-track-item`; textarea and preview `rounded-control p-4`.
  - `MarkdownContent`: inline code small; `pre` and images control.
  - `ImageViewer`: zoom bar `control-track`, its buttons `control-track-item` with a 2px gap; tool buttons and position label control; `2.75rem` becomes `var(--spacing-control)`.
- [ ] **Step 8: `details-mobile.css`.** Menu: panel radius. Sheet: `var(--radius-panel) var(--radius-panel) 0 0`, inline and bottom padding `max(1rem, env(...))`. `.details-bar-button` and menu buttons: token size.
- [ ] **Step 9: Run the details tests and the task checks.** Then compare against `git show HEAD:"app/pages/(user)/files/[id].vue"` and confirm: Escape cancels rename; Edit by click focuses and selects the name; Edit by arrow key leaves focus on the tab; no tab change while saving; image edit, gallery, scan and version history are still wired.
- [ ] **Step 10: Commit** `Share one details card across files, folders and notes`.

---

### Task 4: Home, library lists and list controls

**Files:**
- Modify in `app/pages/(user)/`: `home/index.vue`, `files/index.vue`, `folders/index.vue`, `notes/index.vue`, `favorites/index.vue`, `shared/index.vue`, `trash.vue`
- Modify in `app/components/ui/`: `DataView.vue`, `FolderBrowser.vue`, `ItemFilters.vue`, `ItemGridCard.vue`, `Pagination.vue`, `SearchBox.vue`, `SelectionToolbar.vue`, `SortDropdown.vue`, `TagFilter.vue`, `UploadButton.vue`, `ViewSwitcher.vue`

**Interfaces:** Consumes the Task 1 utilities. `responsive.css` (Task 2) drops the phone overrides for grid cards, filters and page buttons; do not add them back here.

- [ ] **Step 1: Run the guard on these files** and keep the output as the worklist. Expected: exit 1. `SortDropdown.vue` and `UploadButton.vue` report nothing; they need size edits only.
- [ ] **Step 2: Shared controls.**
  - `SearchBox`: `ui.base` is `h-control bg-surface ring-divider`. `UploadButton` and sort trigger: `h-control`. `TagFilter`: `h-control rounded-control`.
  - `SortDropdown`: `ui` is `content: 'min-w-40 rounded-panel'`, `item: 'px-3'`.
  - `ViewSwitcher`: `control-track items-stretch`; buttons `control-track-item rounded-small!`.
  - `ItemFilters`: `control-track items-stretch`, replacing `items-center`, `p-1` and the radius; buttons `control-track-item` without `h-9`.
  - `Pagination`: buttons `size-control rounded-control`.
- [ ] **Step 3: `ItemGridCard`.** Card `rounded-panel p-2`; media `rounded-control`; `.file-details` `px-2 pb-2`. With the 8px card padding the text starts 16px from the edge.
- [ ] **Step 4: `DataView`, `FolderBrowser`, `SelectionToolbar`.**
  - Drop message: `rounded-control`.
  - `FolderBrowser`: `max-phone:p-4`; count badge and item icon `rounded-control`; table cells `px-4 py-3`; `.contents-search` and `.contents-actions` buttons use `var(--spacing-control)` and `var(--radius-control)`; delete the coarse-pointer height rule.
  - `SelectionToolbar`: compact dock `dock-compact:rounded-panel dock-compact:px-4 dock-compact:py-3`; inner group `dock-compact:rounded-control`; action buttons `min-h-control`; dismiss button `size-8`. The wide pill stays `rounded-full`.
- [ ] **Step 5: `home/index.vue`.**
  - Stat cards: `rounded-panel p-4` with no phone radius or padding override. Icon tile `rounded-control`, `max-mobile:rounded-small`. Empty-state tile `rounded-control`. The three `UButton`s: `min-h-control`.
  - Recent file card: `rounded-control! p-2`; the important mark is needed because `ItemGridCard` also sets `rounded-panel`. Link overlay `after:rounded-control`; `:deep(.file-preview)` small radius.
  - `.home-panel` panel radius; `.home-action` control radius and `padding: 1rem`; `.home-action-icon` small; meter small. Delete the 600px radius overrides.
- [ ] **Step 6: Library pages.**
  - Row icon tiles `rounded-control`. File-name input in `files/index.vue`: `rounded-small`. Header buttons with `h-10` pairs: `h-control`.
  - `shared/index.vue`: status select, link input and `.shared-button` `h-control`; status badge `rounded-control`; `.shared-icon` `size-8`; selection bar `rounded-panel px-4 py-3`.
  - `trash.vue`: notice `rounded-panel p-4`; selection bar `rounded-panel px-4 py-3`; `.trash-button` `min-h-control`; `.trash-icon-button` `size-8`.
- [ ] **Step 7: Run the task checks.** Expected: exit 0.
- [ ] **Step 8: Commit** `Apply UI standard to home and library lists`.

---

### Task 5: Inbox, activity, settings and admin pages

**Files:**
- Modify: `app/assets/css/inbox.css`, `app/assets/css/themes.css`
- Modify: `app/components/admin/AdminActivityList.vue`
- Modify in `app/components/inbox/`: `ApproveFileModal.vue`, `FileRequestForm.vue`, `InboxFilePreview.vue`, `RequestQrModal.vue`
- Modify in `app/components/ui/`: `AccentColorPicker.vue`, `AccountSettings.vue`, `LanguageSelector.vue`
- Modify in `app/pages/(user)/`: `activity.vue`, `quarantine.vue`, `inbox/index.vue`, `inbox/[id].vue`, `settings/index.vue`, `settings/hidden.vue`, `settings/personalization.vue`, `settings/preferences.vue`
- Modify in `app/pages/admin/`: `index.vue`, `activity.vue`, `users/index.vue`, `users/new.vue`, `users/[id].vue`

**Interfaces:** Consumes the Task 1 tokens. `.inbox-button`, `.inbox-icon` and `.inbox-input` keep their names; Tasks 3 and 6 use them.

- [ ] **Step 1: Run the guard on these files** and keep the output. Expected: exit 1.
- [ ] **Step 2: `inbox.css`.** Button and input: control radius, `min-height: var(--spacing-control)`; input padding `0.5rem 0.75rem` (the old padding forces 44px). Icon: control radius, `2rem` square, and `var(--spacing-control)` under `(pointer: coarse), (max-width: 600px)`.
- [ ] **Step 3: `themes.css`.** Choice card: control. Theme sample: small. Sample lines: `999px`. Account theme track and buttons: `control-track` and `control-track-item`, no own height or radius.
- [ ] **Step 4: User pages.**
  - `activity.vue`: filter bar and list `rounded-panel p-4`; `.history-input` `min-h-control`; type badge `rounded-control`.
  - `quarantine.vue`: outer list box `rounded-panel p-4`; inner items `rounded-control`.
  - `inbox/index.vue` and `inbox/[id].vue`: boxes `rounded-panel`; icon tiles and badges `rounded-control`; back link and select-all label `min-h-control`; sticky selection bar `px-4 py-3`; summary and filename button `rounded-small`.
  - `settings/hidden.vue`: search box `p-4`; loading text `p-4`; empty state `rounded-panel`.
  - `settings/index.vue`: list `rounded-panel`; rows `first:rounded-t-panel last:rounded-b-panel`.
  - `settings/personalization.vue`: form `rounded-panel`; swatches and preview frame `rounded-control`; everything inside the miniature preview `rounded-small`; "Restore default", Cancel and Save `min-h-control` or `h-control`.
  - `settings/preferences.vue`: boxes `rounded-panel`; fields and buttons `h-control`.
  - `AccountSettings`: card `rounded-panel`; fields and buttons `h-control`. `AccentColorPicker`: box `rounded-panel`, swatches `rounded-control`. `LanguageSelector`: control radius and token height; its menu panel radius.
- [ ] **Step 5: Inbox dialogs.** Dialogs: panel radius. Previewed media and QR image: `rounded-control`. Notes inside `FileRequestForm` and `InboxFilePreview`: `rounded-control p-4`.
- [ ] **Step 6: Admin pages.** Every section, alert and dialog `rounded-panel`; `bg-control/50` and `/60` boxes `rounded-control p-4`; the 36px stat tile `rounded-small`; chart bars `rounded-t-small`; badges `rounded-control`; every button and link-button `min-h-control`; every field `h-control`, in `users/[id].vue` too.
- [ ] **Step 7: Run the task checks.** Expected: exit 0.
- [ ] **Step 8: Commit** `Apply UI standard to inbox, settings and admin pages`.

---

### Task 6: Dialogs, menus, toasts, public pages and offline editor

**Files:**
- Modify in `app/components/ui/`: `ConfirmModal.vue`, `FileQuickPreview.vue`, `FolderFormModal.vue`, `FormSelect.vue`, `ImageEditDialog.vue`, `ItemMenu.vue`, `MoveItemsModal.vue`, `NoteFormModal.vue`, `ShareSettingsModal.vue`, `SharedFolderContents.vue`, `Toast.vue`, `UploadProgress.vue`, `UploadRecoveryNotice.vue`
- Modify: `app/error.vue`, `app/pages/(auth)/login.vue`, `app/pages/request/[token].vue`, `app/pages/shared/[token].vue`
- Modify: `public/filejet-offline/style.css`, `public/filejet-notes-sw.js`

**Interfaces:** Consumes the Task 1 tokens. The offline editor does not load Tailwind and defines its own variables.

- [ ] **Step 1: Run the guard on these files** and keep the output. Expected: exit 1.
- [ ] **Step 2: Dialogs.** All `rounded-panel`; existing 20 and 24px padding stays. Header icon tiles over 36px `rounded-control`; close buttons `size-8`; footer buttons `min-h-control`; text fields `h-control`.
  - `NoteFormModal` title field: `h-control`, dropping `p-3` for `px-3`.
  - `MoveItemsModal`: search field `min-h-control`; folder rows `min-h-control rounded-control px-4 py-2`; breadcrumb buttons `min-h-8 rounded-small`, since they are a compact text path, not form controls.
  - `ImageEditDialog`: panel radius, tools padding `0.75rem 1rem`; keep the phone rule with radius 0.
  - `FileQuickPreview` media: `rounded-control`.
- [ ] **Step 3: Menus.** `ItemMenu` and `FormSelect` menus `rounded-panel`, items `rounded-control`; keep `p-0.75` and item `px-3`, which put text 16px from the edge. Menu trigger stays `size-8`, `rounded-control`.
- [ ] **Step 4: Toasts and notices.** Both toast variants `rounded-panel px-4 py-3`; undo button `min-h-control`, still `rounded-full`; close button `size-8`. `UploadProgress`: `rounded-panel p-4`, bars `rounded-full`. `UploadRecoveryNotice`: `rounded-panel`.
- [ ] **Step 5: Public pages.**
  - `login.vue`: card `rounded-panel`; inputs `h-control px-3` (password keeps `pr-12`), text size unchanged; password toggle `size-8`; login button `h-control`; fingerprint button `size-control`.
  - `request/[token].vue`: card `rounded-panel`; success and drop boxes `rounded-control`; file rows `rounded-control px-4 py-3`; badge and icon tile `rounded-control`.
  - `shared/[token].vue`: cards, content boxes and image `rounded-panel`; icon tiles, badges and status `rounded-control`; password input `h-control`; visibility toggle and fullscreen button `size-control`; `.download-btn` `min-h-control px-4 py-2`; download message `short-screen:p-4`.
  - `SharedFolderContents`: overlay `rounded-panel`; `.folder-button` `inline-flex min-h-control items-center px-3 py-2`. Heading paddings stay `p-5`.
  - `error.vue`: card panel radius; link control radius, `min-height: var(--spacing-control)`, `padding-block: 0.5rem`.
- [ ] **Step 6: Offline editor.** In `:root` add `--radius-panel: 16px; --radius-control: 12px; --radius-small: 8px; --control: 40px`, and set `--control: 44px` under `(max-width: 1100px), (pointer: coarse)`. Buttons and fields: `border-radius: var(--radius-control)`; `button`, `input`, `select`: `min-height: var(--control)` with `padding: 8px 12px`; textarea keeps its padding and height. At 650px, the padding of `header`, `#status`, `main` and `footer` becomes 16px on all sides.
- [ ] **Step 7: Set `CACHE` in `filejet-notes-sw.js` to `filejet-offline-shell-v7`.** Without it, installed clients keep the old stylesheet.
- [ ] **Step 8: Run the task checks.** Expected: exit 0.
- [ ] **Step 9: Commit** `Apply UI standard to dialogs, public pages and offline editor`.

---

### Task 7: Integration

**Files:**
- Modify: `package.json`, `AGENTS.md`, `README.md`

- [ ] **Step 1: Merge Tasks 2 to 6.** No conflicts are expected; a conflict means a task left its file list.
- [ ] **Step 2: Run `node maintenance/check-ui-standard.mjs`** over the whole tree. Expected: exit 0. Fix leftovers with the mapping rules. No exceptions are planned; add one only for a value the standard cannot express, with a reason.
- [ ] **Step 3: Look for leftover sizes:**

```bash
grep -rnE "(^|[^a-z-])(min-h|h|size)-(7|9|10|11)([^0-9]|$)|size-\[2\.[0-9]+rem\]" app --include=*.vue
grep -rnE "(max-phone|max-mobile|max-tiny):(p|px)-(1|2|3)([^0-9]|$)" app --include=*.vue
```

Every hit must be an icon tile, avatar, decorative mock-up or page gap; otherwise fix it.
- [ ] **Step 4: Set `check:style`** to `node maintenance/check-code-style.mjs && node maintenance/check-ui-standard.mjs`.
- [ ] **Step 5: Document.** In `AGENTS.md`, under "Vue, Tailwind ve CSS", add 2 to 4 lines in Turkish: the three radius names and their roles, the 16px text inset, the `sidebar` and `control` sizes, and that `check:style` enforces the radii. In `README.md`, extend the `check:style` description by one sentence.
- [ ] **Step 6: Run** `npm run check:style`, `npm test`, `npm run typecheck`, `npm run build`. Expected: exit 0 each. If the locale build leaves `shared/generated/messageCatalog.ts` modified with no content diff, do not commit it.
- [ ] **Step 7: Visual check** where a development instance is available, at 1440, 1000, 390 and 320px, light and dark, in Turkish and German: `/home` against `/files` (sidebar must not move or resize), one file, folder and note, `/admin`, both drawers, `/login`, one public share, one dialog, pagination and filters. If no instance is available, report this step as not done.
- [ ] **Step 8: Commit** `Enforce UI standard in style checks`.
