# FileJet Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show signed-out visitors a public page at `/` that explains FileJet and leads account holders to sign in.

**Architecture:** A route middleware sends signed-in users from `/` to `/home` before the page renders; everyone else gets a server-rendered page. `app/pages/index.vue` holds only page meta, SEO and section order. Each section is a component in `app/components/site/`. The share example's rules live in a pure util, so they are tested without a browser.

**Tech Stack:** Nuxt 4, Vue 3, Tailwind CSS 4, Nuxt Icon with the installed Solar set, `@nuxtjs/i18n`, `node:test`.

**Spec:** `docs/superpowers/specs/2027-01-02-filejet-website-design.md`

**Order:** Tasks 1, 2 and 3 run one after another in the same worktree.

## Global Constraints

- Follow `AGENTS.md`: 4 spaces, no semicolons, single quotes, multi-line bodies, no comments. No new dependencies.
- The spec's layout values, copy tables and "not used" list are binding. Copy the texts exactly, including `’` in Turkish.
- No other route, API, schema, `robots.txt`, login, shared or request file changes.
- Every visible text goes through `$msg` or `localize`. Add its entry to `i18n/locales/{en,tr,de}.json` under `messageKey(english)`; never add a second entry for a key that exists.
- After editing locales run `npm run locales:build` and commit `shared/generated/messageCatalog.ts` and `public/filejet-offline/locales/*.json` with them. Do not edit those files by hand.
- Components are auto-imported without a path prefix, so file names start with `Site`.
- Use `h-control`, `rounded-panel`, `rounded-control`, `rounded-small` and theme colours. No hex values, shadows or gradients.
- Do not reuse the global classes `header-bar`, `search-box`, `data-view`, `items-grid`, `user-layout` or `public-share-page`; they carry app styles.
- No `ClientOnly`, no fetch, no browser storage in `app/components/site/`.
- Do not read or create `.env`. Do not push.

### Checks at the end of every task

Run one at a time, never in parallel:

```bash
npm test               # 0 failures
npm run check:style    # exit 0
npm run typecheck      # exit 0
git diff --stat        # only this task's files and the generated catalogs
```

### Browser setup

Run `npm run build` first, then start the server with throwaway values. Signed-out pages need no database; cleanup errors about the database in the log are expected.

```bash
DATABASE_URL="postgresql://x:x@127.0.0.1:1/x" AUTH_SECRET="0123456789abcdef0123456789abcdef" PORT=3210 node .output/server/index.mjs
```

## Review Focus

1. An invalid or expired session cookie at `/` must show the site, not an error or a redirect. Pinned by Task 1's middleware test and its `curl` step.
2. A signed-in user must never see the site flash before `/home`. Pinned by Task 1's tests: the redirect is in middleware and the page has none of its own.
3. 320px width with German text: header, buttons, example controls and file rows must not overflow. Checked in the browser in every task; a node test cannot measure it.
4. Section links and `scroll-restore.client.ts`: a hash change keeps the path, so no restore may start and the target must stop below the header. The same-path rule is pinned by the existing test "a changed query and a failed navigation leave the page alone"; position, Back and Forward are checked in Task 3's browser step.
5. Existing ways to `/`, and the offline worker: old bookmarks, `/login`, log out, the 404 page and offline notes must behave as before. The worker only answers `/notes` navigations and its own assets. Pinned by Task 3's worker test and Task 1's `curl` step.
6. Limit 1 with fast repeated clicks must count one download. Pinned by Task 2's util test and a double click in the browser.
7. Server and browser must render the same dates. Pinned by Task 3's fixed-UTC formatter test; the browser console must show no hydration warning.

---

### Task 1: Route, page shell, header, hero, footer and SEO

**Files:**
- Create: `app/middleware/landing.ts`, `app/utils/siteSections.ts`, `app/utils/siteMetadata.ts`
- Create: `app/components/site/SiteHeader.vue`, `SiteHero.vue`, `SiteFooter.vue`
- Modify: `app/pages/index.vue`, `i18n/locales/{en,tr,de}.json`
- Generated: `shared/generated/messageCatalog.ts`, `public/filejet-offline/locales/*.json`
- Test: `tests/site.test.mjs`

**Interfaces:**
- Produces: `siteSections: { id: string; readonly label: string }[]`, empty in this task. Labels are getters that call `localize`, as in `themes.ts`. Tasks 2 and 3 add an entry together with the section it points to, so no link is ever dead.
- Produces: `createSiteMetadata(origin: string): { title, description, url, image, imageWidth, imageHeight }`, with `title` and `description` as getters.
- Produces: middleware `landing`.

- [ ] **Step 1: Write failing tests** in `tests/site.test.mjs`. Load the middleware with `loadSource` and stub `defineNuxtRouteMiddleware`, `useAuthUser` and `navigateTo`.

| Test name | Assertion |
|---|---|
| a signed-in user goes from the site to the dashboard | with a user, `navigateTo` is called once with `/home` and its result is returned |
| a visitor without a valid session stays on the site | with `null`, which is what `auth.ts` sets after any failed `/api/users/@me`, the result is `undefined` and `navigateTo` is not called |
| a failed session check counts as signed out | run `app/plugins/auth.ts` with `useRequestFetch` returning a function that rejects with status 401; the user is `null` and `authLoaded` is `true` |
| the page redirects only through the middleware | `index.vue` contains `middleware: 'landing'` and no `navigateTo` |
| site metadata uses absolute addresses | for `https://files.example`, `url` is `https://files.example/`, `image` is `https://files.example/images/filejetlogo.png`, size 1672 x 941 |
| every section link has a target | for each `siteSections` entry, one file in `components/site/` contains `id="<entry id>"`; ids are unique |
| the site needs no client code to show its texts | no file in `components/site/` contains `ClientOnly`, `$fetch`, `useFetch`, `localStorage` or `sessionStorage` |

- [ ] **Step 2: Run** `node --test tests/site.test.mjs`. Expected: FAIL, `app/middleware/landing.ts` not found.
- [ ] **Step 3: Add the copy** from the spec tables "Sayfa başlığı ve açıklaması" and "Üst çubuk, hero ve footer". Run `npm run locales:build`.
- [ ] **Step 4: Write the middleware, utils and page.**
  - `index.vue`: `definePageMeta({ middleware: 'landing' })`, no layout. Template order: skip link to `#content`, `SiteHeader`, `main#content` with `tabindex="-1"`, `SiteFooter`.
  - `useSeoMeta` takes getter functions so a language change updates the head: title, description, ogTitle, ogDescription, `ogSiteName: 'FileJet'`, `ogType: 'website'`, ogUrl, ogImage, ogImageWidth, ogImageHeight, `ogImageAlt: 'FileJet'`, `twitterCard: 'summary'`. Canonical through `useHead`. Origin from `useRequestURL().origin`, as in `shared/[token].vue`.
- [ ] **Step 5: Write the three components.**
  - `SiteHeader`: `sticky top-0 z-10`, 64px, one `nav` labelled `Page sections`, hidden by `max-laptop:hidden` and left out while `siteSections` is empty. `LanguageSelector` sits in a wrapper of 160px, `max-phone:w-32`, because its own width is 13rem capped at 100%. The word "FileJet" gets `max-phone:sr-only` so the logo link keeps its name.
  - Section links are `NuxtLink` with `{ path: '/', hash: '#' + id }`. Sign in is `NuxtLink to="/login"`.
  - `SiteHero`: H1, paragraph, primary Sign in, account note, then a default slot for the example. The second link arrives in Task 3 with its target.
  - `SiteFooter`: three columns above 800px, stacked below; account note under a divider line.
- [ ] **Step 6: Run** `node --test tests/site.test.mjs`. Expected: PASS. Then run the checks at the end of every task.
- [ ] **Step 7: Check the built server.**

```bash
curl -si http://localhost:3210/ | head -1                                        # 200
curl -si -H "Cookie: filejet_session=broken.value" http://localhost:3210/ | head -1   # 200
curl -s -H "Cookie: filejet-locale=tr" http://localhost:3210/ | grep -c "kontrol sende kalsın"                        # at least 1
curl -s http://localhost:3210/ | grep -o '<link rel="canonical"[^>]*>'            # http://localhost:3210/
curl -si http://localhost:3210/home | grep -i "^location"                         # /login
curl -si http://localhost:3210/login | head -1                                    # 200
```

- [ ] **Step 8: Check in the browser** at 1440, 768 and 320px, in all three languages: no horizontal scroll, language and Sign in visible, language changes at once, the skip link is the first tab stop and works, no console errors.
- [ ] **Step 9: Commit** `Show signed-out visitors a public page`.

---

### Task 2: Live share example

**Files:**
- Create: `app/utils/shareExample.ts`, `app/components/site/SiteShareExample.vue`
- Modify: `app/pages/index.vue`, `app/utils/siteSections.ts`, locale files and generated catalogs
- Test: `tests/share-example.test.mjs`

**Interfaces:**
- Consumes: `siteSections` and the `SiteHero` slot from Task 1.
- Produces:

```ts
export const sampleSharePassword = 'filejet-42'
export const shareExampleDays = [0, 2, 8, 31] as const
export type ShareExampleExpiry = 'never' | '1' | '7' | '30'
export type ShareExampleView = 'file' | 'password' | 'unavailable'
export type ShareExampleOwnerStatus = 'active' | 'limit-reached' | 'expired'
export interface ShareExample {
    hasPassword: boolean
    expiry: ShareExampleExpiry
    maxDownloads: number | null
    openedAfterDays: (typeof shareExampleDays)[number]
    isUnlocked: boolean
    downloadCount: number
}
export type ShareExampleSettings = Pick<
    ShareExample,
    'hasPassword' | 'expiry' | 'maxDownloads' | 'openedAfterDays'
>

createShareExample(): ShareExample
changeShareExample(state: ShareExample, changes: Partial<ShareExampleSettings>): ShareExample
unlockShareExample(state: ShareExample, password: string): ShareExample
downloadShareExample(state: ShareExample): ShareExample
getShareExampleView(state: ShareExample): ShareExampleView
getShareExampleOwnerStatus(state: ShareExample): ShareExampleOwnerStatus
readDownloadLimit(value: string | number): number | null | undefined
```

All functions are pure and return a new object when something changes. `readDownloadLimit` returns `null` for an empty value and `undefined` for an invalid one.

- [ ] **Step 1: Write failing tests** in `tests/share-example.test.mjs`.

| Test name | Assertion |
|---|---|
| the example starts with an open link | no password, `'7'`, limit 3, day 0, count 0; view `file`, status `active` |
| a link closes on the day it expires | `'1'` with day 2, `'7'` with day 8 and `'30'` with day 31 are `unavailable`; `'7'` with day 2 and `never` with day 31 are `file` |
| a password comes before the file | password on gives `password`; a wrong password keeps it; the sample password gives `file` |
| a closed link never asks for the password | password on with an expired link or a reached limit gives `unavailable` |
| changed settings ask for the password again | unlock, then change any setting; `isUnlocked` is `false` |
| a limit of one counts one download | limit 1, `downloadShareExample` twice; count is 1, view is `unavailable` |
| nothing downloads behind a password or an expired link | the count does not change |
| a higher or removed limit reopens the link and keeps the count | limit 1, download, then limit 2: count 1 and `file`; then `null`: `file` |
| a limit below the used count closes the link | 2 downloads, limit 1 gives `unavailable` |
| the owner sees the limit before the end date | both reached gives `limit-reached`, only expired gives `expired` |
| the limit follows the rules of the share form | `''` gives `null`; `1`, `'3'` and `1000000` give numbers; `0`, `-1`, `1.5`, `1000001` and `'abc'` give `undefined` |
| state functions leave their input alone | deep-frozen input does not throw |

- [ ] **Step 2: Run** `node --test tests/share-example.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Write the util** until the tests pass.
- [ ] **Step 4: Add the copy** from "Canlı paylaşım örneği", then run `npm run locales:build`. Entries listed under "Katalogdan" exist already.
- [ ] **Step 5: Write `SiteShareExample.vue`** with `id="sharing"` and an H2 `Try a share link`; place it in the hero slot and add `{ id: 'sharing', label: 'Sharing' }` to `siteSections`.
  - One `rounded-panel border border-divider bg-surface` box, two halves with a 1px line between them, a strip below. Halves are `section` elements with an H3. The note "This is an example. No file is uploaded." stands beside the H2.
  - Left: native checkbox, `select`, number input and two quick buttons. An invalid limit sets `aria-invalid`, links the error through `aria-describedby` and leaves the last valid limit in the state.
  - Right: the day `select` on top, then one of three views with the icons, titles and texts of `shared/[token].vue`. `410` is plain text, not a badge. All views share one minimum height so the page below does not jump.
  - The password field is `type="text"` with `autocomplete="off"`, prefilled with the sample: it is not a real password and browsers must not offer to save it. Any settings change refills it and clears the error.
  - After a download or unlock, wait for `nextTick`; if the pressed button is gone, focus the heading of the right half (`tabindex="-1"`).
  - The strip has one `aria-live="polite" aria-atomic="true"` element with the status sentence, `Download started` after a download, and the count. Without a limit use `Downloads used: {p0}`.
  - Give every `label` a `for` built with `useId()`.
- [ ] **Step 6: Run** the checks at the end of every task. Expected: PASS, including "every section link has a target".
- [ ] **Step 7: Check in the browser.**
  - Limit 1, double click on Download File: count `1 of 1`, link unavailable, focus on the heading. Raise the limit to 2: the file is back.
  - Password on: unlock with the sample; change it and see the error. Expiry 7 days and "In 8 days": unavailable.
  - Limits `0`, `1.5` and empty. Keyboard only, with visible focus everywhere.
  - Network panel: no request from the example. Disable JavaScript: settings and the file view are readable.
  - 320px in German and 768px in Turkish: no overflow, halves stacked.
- [ ] **Step 8: Commit** `Let visitors try a share link on the public page`.

---

### Task 3: Remaining sections, questions, worker version and README

**Files:**
- Create: `app/components/site/SiteReceiving.vue`, `SiteLibrary.vue`, `SiteSecurity.vue`, `SiteQuestions.vue`, `app/utils/siteExamples.ts`
- Modify: `app/pages/index.vue`, `app/utils/siteSections.ts`, `app/components/site/SiteHero.vue`, `public/filejet-notes-sw.js`, `README.md`, locale files and generated catalogs
- Test: `tests/site.test.mjs`

**Interfaces:**
- Consumes: `siteSections` from Task 1, `formatFileSize` and `getFileIcon` from `app/utils/file.ts`, `currentLocaleTag` from `app/utils/messages.ts`.
- Produces in `siteExamples.ts`:

```ts
export type ExampleReview = 'pending' | 'approved' | 'rejected'
export interface ExampleUpload { id: string; name: string; sender: string; size: number; review: ExampleReview }
export interface ExampleItem { kind: 'folder' | 'file' | 'note'; name: string; mimeType: string | null; size: number | null; modified: string }
export const exampleItems: ExampleItem[]
createExampleUploads(): ExampleUpload[]
reviewExampleUpload(uploads: ExampleUpload[], id: string, review: 'approved' | 'rejected'): ExampleUpload[]
formatExampleDate(value: string, locale: string): string
```

- [ ] **Step 1: Write failing tests** in `tests/site.test.mjs`.

| Test name | Assertion |
|---|---|
| a reviewed example file keeps its first decision | approve one: it is `approved`, two stay `pending`; rejecting the same one afterwards changes nothing; the input array is unchanged |
| example dates do not depend on the time zone | `formatExampleDate('2027-01-01T23:30:00.000Z', 'en-US')` contains `Jan 1`; the source sets `timeZone: 'UTC'` |
| the site lists its sections in page order | `siteSections` ids are `sharing`, `receiving`, `library`, `security`, `questions` |
| the offline worker leaves the site alone | run `filejet-notes-sw.js` in `node:vm` with stubbed `self` and `caches`; a `navigate` request for `/` does not call `respondWith`, one for `/notes` does |
| the offline worker has a new cache for the changed texts | the cache name is `filejet-offline-shell-v10` |

- [ ] **Step 2: Run** `node --test tests/site.test.mjs`. Expected: the new tests FAIL.
- [ ] **Step 3: Write `siteExamples.ts`** with the files, senders and sizes from the spec, then add the copy from the remaining four tables and run `npm run locales:build`.
- [ ] **Step 4: Write the four sections** and add their `siteSections` entries: `receiving` "Receiving files", `library` "Files and notes", `security` "Security", `questions` "Questions".
  - `SiteReceiving`: text and list in two columns above 900px. Approve and Reject have `aria-label` from `Approve {p0}` and `Reject {p0}`. After a decision the status text replaces both buttons and takes focus. `Waiting for review: {p0}` is the `aria-live` element. `Reset example` appears when nothing is pending and returns focus to the first Approve button.
  - `SiteLibrary`: semantic `table` with an `sr-only` caption `Example folder`, no links or checkboxes; then a `dl` of four facts in two columns with divider lines.
  - `SiteSecurity`: three columns with 1px lines, no boxes or icons.
  - `SiteQuestions`: five native `details`, H2 and account note beside them above 900px. `summary` is at least `min-h-control` high with a Solar arrow that turns when open.
  - `SiteHero`: add the second link "See what FileJet does" to `#receiving`.
  - Every section has `scroll-mt-20` and one H2; heading levels do not skip.
- [ ] **Step 5: Raise the worker cache** from `v9` to `v10`, once for the whole feature.
- [ ] **Step 6: Edit `README.md`.** Add under Features a short "Public page" part: signed-out visitors see the page at `/`, signed-in users go to `/home`, sections live in `app/components/site/`, there is still no public sign-up.
- [ ] **Step 7: Run** the checks at the end of every task, then `npm run build`. Expected: all exit 0.
- [ ] **Step 8: Check in the browser** with the built server.
  - Each header and footer link stops with its heading visible below the header. Back and Forward return to the earlier position. Opening `/#questions` directly works.
  - Review all three files by keyboard; focus is never lost.
  - 1440, 900, 768 and 320px in German and Turkish: no overflow, no half-empty section, footer filled. Set `data-theme` variables to the light palette once and check contrast.
  - JavaScript off: every text is readable and the questions open.
  - No hydration warnings. Every claim matches the spec's "Doğrulanan iddialar".
- [ ] **Step 9: Commit** `Explain receiving, storing and protecting files on the public page`.
