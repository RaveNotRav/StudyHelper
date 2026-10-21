# StudyHelper Audit Report
- **Project:** StudyHelper (`study-helper` v1.0.1)
- **Audit root:** `C:\Users\brain\Downloads\StudyHelper-main\StudyHelper-main`
- **Audit date:** 2026-10-21
- **Scope:** Electron/React/IndexedDB desktop study app
- **Status:** Phases 1–4 complete; Phase 5 awaiting approval
- **Source changes:** None. Only `npm run build` regenerated `dist/`; temporary harnesses live outside the repo.

> **Scope note:** The originally requested FastAPI/PEC 2017/SQLite audit does not apply to this project. There is no Python backend, no FastAPI, no SQLite database, and no PEC 2017 clearance logic. Those sections are marked N/A; the equivalent audit targets are the Electron shell, IndexedDB persistence, and the client-side quiz engine.

---

## Executive Summary

StudyHelper looks and feels like a finished product: the neumorphic UI renders, PPTX and PDF upload/parsing work, documents persist in IndexedDB, and the viewer displays content. The core study feature, however, is not reliable.

**Critical findings**

1. **The current source cannot reproduce/run the Electron app.** `package.json:6` points to `electron/main.js`, and `electron:dev` points to `electron/launch.js`; neither file exists. Only a nested copy exists at `electron/MyApp/*`.
2. **Quiz generation returns zero questions for realistic documents.** A real PPTX with eight definition-style sentences produced: “There is not enough unique information in this lesson to generate valid questions.” All quiz types tested returned 0.
3. **Answer validation accepts empty and partial answers.** `checkAnswerMatch('', 'Nucleus')` returns `close`; `checkOutputMatch('cat', 'bat')` returns `close`; `checkOutputMatch('', 'print(1)')` returns `close`.
4. **The generated quiz content has correctness/grammar defects.** The fill-in-the-blank builder creates `_____ refers to Photosynthesis.` with answer `Photosynthesis`; true/false creates `Photosynthesis is converts light energy...`.

**High-impact findings**
- Quiz result screen hard-codes **100%** (`studyhelper-bundle.js:38`).
- `QuizContainer` ignores its `quizType` prop, always requests `mixed`, and truncates to **30** questions despite the “50-Question” claim.
- Quiz results are written but never read; there is no history UI.
- IndexedDB write failures are swallowed and still reported as success; full base64 files are stored; deleted documents leave orphan quizzes.
- `webSecurity: false`; no CSP; Google Fonts are fetched from the network; PDF worker is configured from a CDN.
- PDF parsing/viewer works, but the viewer eagerly renders every page and re-renders all pages on every zoom step.
- There is no test script, no lint script, no typecheck script, and no test files.
- The application logic is a 689 KB minified bundle with no unminified source.

**Verified positives**
- `npm run build` succeeds.
- Vite dev server serves the app; headless Edge renders it.
- A real PPTX upload parses, persists, displays all slides, and opens in the viewer.
- A real PDF upload parses and renders; it also parsed with browser networking disabled.
- Electron `nodeIntegration: false` and `contextIsolation: true` are correctly set in the actual main process.

**Release recommendation:** Do not present this as a working quiz/study product until P0-1 through P0-4 are fixed and covered by tests.

---
## Phase 1 — Project Context & File Map
### 1.1 Actual technology stack

| Layer | Technology | Evidence |
|---|---|---|
| Desktop shell | Electron `44.3.0` (root), `31.x` in nested copy | `package.json:33`; `electron/MyApp/package.json` |
| Build/dev | Vite `8.2.2`, React plugin, `electron-builder` `26.15.3` | `package.json:27-35`; `vite.config.js` |
| UI | React `18.3.1`, JSX runtime bundled | `src/vendor/studyhelper-bundle.js`; installed versions |
| Persistence | IndexedDB `StudyHelperDB` v2 | `studyhelper-bundle.js:30` |
| PDF | `pdfjs-dist` `6.3.289` | installed dependency; `studyhelper-bundle.js:39` |
| PPTX | JSZip `3.10.1` + DOMParser | `studyhelper-bundle.js:42` |
| Styling | Custom CSS, neumorphic design, dark-theme variables | `src/vendor/studyhelper.css` |
| Extras | `canvas-confetti`, Web Audio API | bundle |

### 1.2 Entry points

| Entry | Status | Notes |
|---|---|---|
| `index.html:25` → `src/main.jsx` | Works | `src/main.jsx` is only 2 lines: imports CSS and vendor bundle |
| `package.json:6` → `electron/main.js` | **Missing** | Root `electron/` contains only `MyApp/` |
| `package.json:12` → `electron/launch.js` | **Missing** | `electron:dev` cannot start |
| `electron/MyApp/main.js` | Present | Actual Electron main; not wired to root scripts |
| `electron/MyApp/launch.js` | Present | Waits for Vite on `localhost:5173`, then runs `electron .` |
| `electron/MyApp/preload.js` | Present | Exposes window controls/app-icon API |
| `dist-electron/win-unpacked/resources/app.asar` | Present | Contains `electron/main.js`, `launch.js`, `preload.js`, and `dist/` |

The packaged asar still contains the missing root Electron files, and they are hash-identical to the `electron/MyApp` copies. This proves the app was packaged from an earlier root layout; the current source tree was reorganized incorrectly.

### 1.3 File inventory

| Path | Size / shape | Role |
|---|---|---|
| `src/vendor/studyhelper-bundle.js` | 689,436 bytes, 46 physical lines | All application logic/UI, minified |
| `src/vendor/studyhelper.css` | 5,552 bytes | All styles; imports Google Fonts |
| `src/main.jsx` | 76 bytes | Mounts vendor bundle |
| `electron/MyApp/main.js` | 3,751 bytes | Electron main, IPC, icon settings |
| `electron/MyApp/preload.js` | 563 bytes | Context bridge |
| `electron/MyApp/launch.js` | 646 bytes | Dev launcher |
| `electron/MyApp/package.json` | v1.0.0 | Stale nested app metadata |
| `electron/MyApp/dist/` | Nested build artifacts | Duplicate/broken packaged copy |
| `dist/` | 688.72 kB JS + 5.55 kB CSS + icon | Current web build |
| `dist-electron/win-unpacked/` | Packaged app | 79 MB app.asar; 5,944 entries |
| `README.md` | 2,115 bytes | Feature claims, install/dev docs |
| `public/icon.ico`, `build/icon.ico`, `icon.ico` | 285,478 bytes each | Duplicate icons |

### 1.4 Commands

`npm run build` passes; `npm run dev` serves port 5173; `node electron/launch.js` fails with `MODULE_NOT_FOUND`; `npm test`, `npm run lint`, and `npm run typecheck` are missing.

### 1.5 Scope boundary / N/A

| Requested area | Result |
|---|---|
| FastAPI endpoints | **N/A** — no backend |
| PEC 2017 clearance rules | **N/A** — no rule engine |
| SQLite schema | **N/A** — IndexedDB instead |
| pytest/pytest-asyncio/pytest-cov | **N/A** — no Python project |

The only rule-like logic is the quiz source-grounding/validation pipeline, audited below.

---
## Phase 2 — Architecture & Data Flow

### 2.1 High-level flow

```text
Electron main process
  ├─ BrowserWindow (frameless, 1280x830)
  ├─ preload contextBridge: window controls + app icon IPC
  └─ renderer loads dist/index.html (prod) or localhost:5173 (dev)

Renderer (single React app in minified bundle)
  ├─ App state: theme, view, documents, selected document, quiz type
  ├─ Library: upload, search, edit title, delete, open, quiz
  ├─ DocumentViewer: PPTX slide cards / PDF canvas pages
  └─ QuizContainer: generate, answer, score, result screen
        │
        └─ IndexedDB StudyHelperDB v2
             ├─ documents: id, title, fileName, fileType, fileSize,
             │             pageCount, parsedText, slides, fileDataBase64
             └─ quizzes: id, docId, quizType, score, maxScore, createdDate
```

### 2.2 Electron process
- `BrowserWindow` is frameless; title bar is custom.
- `nodeIntegration: false`, `contextIsolation: true` — good.
- `preload` exposes only `minimize/maximize/close`, app-icon choose/set/reset/get.
- `setWindowOpenHandler` opens `http(s)` externally; non-http(s) windows are allowed.
- No `will-navigate` guard.
- `webSecurity: false` is set “to allow local blob/file streams” (`electron/MyApp/main.js:46`).
- Default icon path is `../public/icon.ico` (`main.js:7`); `public/icon.ico` is not in `app.asar`.
- `mainWindow.webContents.session.clearCache()` runs on every window creation.

### 2.4 IndexedDB schema

`DB_NAME = 'StudyHelperDB'`, `DB_VERSION = 2` (`studyhelper-bundle.js:30`).

| Store | keyPath | Indexes |
|---|---|---|
| `documents` | `id` | `uploadDate`, `title` |
| `quizzes` | `id` | `docId`, `createdDate` |

Observed document fields include `id`, `uploadDate`, `title`, `fileName`, `fileType`, `fileSize`, `pageCount`, `parsedText`, `slides`, and `fileDataBase64`. PDF parser also returns `fileDataBase64`; PPTX parser returns `fileDataBase64` plus slide `images` data URLs.

### 2.5 Data flows

**Upload/parse:** `Library` accepts drop/click → `App` routes `.pdf` to `parsePDFFile` (`studyhelper-bundle.js:39`) or `.pptx/.ppt` to `parsePPTXFile` (`:42`) → parser returns metadata/text/slides/`fileDataBase64` → `saveDocument` writes to `documents` → `getAllDocuments` reloads sorted by `uploadDate`.

**Quiz:** `QuizContainer` calls `generateQuiz(c, 'mixed', 50)` → extraction/builders/schema validation/`auditSourceGrounding` → shuffle/cap → `QuizContainer` re-caps to 30 → `saveQuizResult` writes `quizzes` (percentage display is hard-coded 100%).

### 2.6 API / PEC equivalence
- **No HTTP API, no FastAPI routes, no SQLite.** All parsing, generation, scoring, and persistence are client-side.
- **No PEC 2017 clearance rules.** There is no concept of prior period, clearance, penalty, or tax computation.
- The closest equivalent to a business-rules engine is the quiz pipeline: `extractDefinitions` → type builders → schema validation → source grounding. That pipeline is the main source of defects.

---
## Phase 3 — Feature Audit

### 3.1 Claimed vs actual

| README claim | Actual | Verdict |
|---|---|---|
| “100% Offline” | Core parsing works offline; page load still fetches `fonts.googleapis.com` / `fonts.gstatic.com`; PDF worker configured from cdnjs | **Partial / claim overstated** |
| “Import PowerPoint and PDF” | Both work; real PPTX and PDF uploads parsed successfully | **Pass** |
| “Read full document text continuously” | PPTX slides and PDF pages render; PDF text is canvas-based | **Pass** |
| “IndexedDB saves imported files, edit titles, search by keyword, delete” | IndexedDB works; edit/delete implemented; search only title/fileName, not content | **Partial** |
| “Smart 50-Question Hard Quiz Engine” | Requests 50, displays max 30, and returned 0 for realistic content | **Fail** |
| “5 Interactive Quiz Types” | 7 types declared; matchmaking UI is dead; sample produced only 3 types with grounding disabled | **Fail / misleading** |
| “MCQ with challenging distractors” | Builder exists but requires 3 distractors with topic score ≥3; no MCQ in sample | **Unverified / fragile** |
| “True/False inverted assertions” | Builder exists; produces ungrammatical statements | **Partial** |
| “Fill in the Blanks with character length hints” | Builder exists; definition path leaks the answer; no length hints found | **Fail** |
| “Identification with exact terminology” | Builder exists; works, but prompts can be awkward | **Partial** |
| “Matchmaking Game” | UI branch exists; no generator and `QUESTION_TYPES` excludes it | **Not implemented** |
| “Light & Dark mode” | Toggle works; app forces light on mount; not persisted | **Partial** |
| “Custom app icon” | IPC works in dev; packaged default icon path is missing | **Partial** |
| “Audio feedback & confetti” | Present | **Pass** |

### 3.2 Quiz engine deep dive (critical)

**3.2.1 `extractDefinitions` is lossy**

On an eight-sentence biology document, it extracted only **one** definition:

```text
DEF {
  term: "Photosynthesis",
  definition: "which plants convert light energy into chemical energy",
  source_sentence: "Photosynthesis is the process by which plants convert light energy into chemical energy."
}
```

It found 0 key concepts and 1 usable fact. This is not a viable basis for a 50-question quiz.

**3.2.2 `buildDefinitionQuestions` leaks answers and creates bad grammar**

For that one definition it generated three questions:

```text
identification | What is the term for "which plants convert light energy into chemical energy" | answer: Photosynthesis
fill_in_blank  | _____ refers to Photosynthesis. | answer: Photosynthesis
true_false     | Photosynthesis is which plants convert light energy into chemical energy. | answer: true
```
- The fill-in-the-blank prompt literally contains its answer.
- The true/false statement is ungrammatical because `tfJoin` inserts “is” before a definition that already begins with a verb.
- The identification prompt exposes the definition but is awkward.

**3.2.3 `auditSourceGrounding` rejects valid paraphrases**

`validateSourceGrounded` (`studyhelper-bundle.js:27`) requires the normalized question text to be a substring of a source/definition string, or vice versa. Definition-based questions are paraphrases; they fail this test. `auditSourceGrounding` (`:37`) filters out those questions.

Verified behavior:

```text
mixed     => 0 questions
random    => 0 questions
multiple_choice => 0
true_false => 0
identification => 0
fill_in_blank => 0
essay => 0
math_solving => 0
programming => 0
```

With grounding disabled in a temporary copy, the same content produced **6** questions:

```text
fill_in_blank | _____ refers to Osmosis. | answer: Osmosis
identification | What is the term for "converts light energy into chemical energy" | answer: Photosynthesis
fill_in_blank | _____ refers to Photosynthesis. | answer: Photosynthesis
true_false | Photosynthesis is converts light energy into chemical energy. | answer: true
true_false | Photosynthesis is moves water across a semipermeable membrane. | answer: false
identification | What is the term for "moves water across a semipermeable membrane" | answer: Osmosis
```

So the grounding stage is not a quality filter; it is a functional blocker. The underlying builders are also not producing publishable content.

**3.2.4 End-to-end reproduction**

A real PPTX was created with 8 definitions, uploaded through the UI, parsed, saved, and listed. Clicking **Generate Quiz** produced:

```text
Quiz Generation Notice
There is not enough unique information in this lesson to generate valid questions.
```

This was reproduced with both seeded and uploaded documents.

**3.2.5 Answer matching accepts empty/partial answers**

`checkAnswerMatch` (`studyhelper-bundle.js:30`):

```text
checkAnswerMatch('', 'Nucleus')   => 'close'
checkAnswerMatch('a', 'ATP')      => 'close'
```

`checkOutputMatch` (`:30`):

```text
checkOutputMatch('cat', 'bat')         => 'close'
checkOutputMatch('', 'print(1)')       => 'close'
```

Cause: `et.includes(rt) || rt.includes(et)` treats the empty string as a substring of everything, and short answers use a Levenshtein threshold of 2. The fill-in/identification input’s Enter handler submits without checking for empty input, even though the submit button is disabled.

**3.2.6 `QuizContainer` contract violations**
- It receives `quizType` but calls `generateQuiz(c, 'mixed', 50)` (`studyhelper-bundle.js:37`).
- It caps the displayed quiz to 30 (`:38`).
- The loading copy says “Generating 50-Question Hard Mixed Quiz...”.
- The result screen renders `[100, '%']` unconditionally (`:38`), so every result looks perfect.
- `saveQuizResult` hard-codes `quizType: 'random_mixed_50'` (`:38`).
- No code reads the `quizzes` store; results are write-only.
- “Start Another Quiz” reloads the entire app (`window.location.reload()`) instead of starting another quiz.

### 3.3 Document parsing and viewer

**PPTX**
- Upload, JSZip parse, slide text extraction, IndexedDB save, and viewer all worked with a real minimal PPTX.
- Viewer displayed all slides continuously; no pagination needed.
- It renders only `c.images[0]` per slide, so additional images on a slide are discarded.
- Extracts every `ppt/media` image into a data URL map; this can duplicate storage and bloat IndexedDB.
- Legacy `.ppt` is rejected with a helpful message.

**PDF**
- Upload, pdf.js parse, IndexedDB save, and viewer worked with a real minimal PDF.
- Parsing also succeeded with browser networking disabled, demonstrating offline-capable fallback.
- The viewer renders **all pages eagerly** in a loop (`DocumentViewer`, `studyhelper-bundle.js:15`), appending canvases into the DOM.
- `useEffect` depends on zoom (`rt`), so every zoom step clears and re-renders every page.
- Each re-render decodes the full base64 PDF again and creates a new pdf.js document; no `destroy()`/cancel path was found.
- No local PDF worker asset exists in `dist/`; `GlobalWorkerOptions.workerSrc` points to cdnjs (`:39`). Offline fallback worked in the test, but the external dependency is unnecessary and fragile under CSP.
- No page virtualization, no image/page caching, no worker offload.

### 3.4 Storage and library behavior
- `sanitizeForIndexedDB` skips only `fileData`, `buffer`, and `arrayBuffer` (`studyhelper-bundle.js:30`); it does **not** skip `fileDataBase64`.
- Both parsers return full `fileDataBase64` (PDF `:39`, PPTX `:42`), so entire source files are stored in IndexedDB as base64 (about 33% larger than binary).
- PPTX slide images are stored as data URLs in `slides[].images`.
- `saveDocument` logs IndexedDB put errors and then resolves the document id anyway (`:30`); `saveQuizResult` does the same. UI can show success while nothing was saved.
- `deleteDocument` only deletes from `documents`; associated `quizzes` records are left behind.
- No file-size limit; no quota handling; no duplicate detection; no cleanup of old quiz records.
- Search filters only `title` and `fileName` (`:8`), not `parsedText`.
- `getAllDocuments` sorts by upload date; on read failure it logs and returns `[]`.

### 3.5 UI/UX
- Mojibake is present in UI strings, e.g., the metadata bullet renders as `ΓÇó`; warning/check icons use strings such as `ΓÜá∩╕Å` and `Γ£à` (`studyhelper-bundle.js:38`).
- `README.md` likewise contains mojibake (`README.md:1,7,22,46`) and a duplicated UTF-16-style tail (`README.md:53-55`).
- Dark mode toggles `data-theme`, but `App` forces `light` on mount and nothing persists the choice; it resets on reload.
- No app-level error boundary was found; a render error can blank the app.
- Icon-only window/nav buttons generally lack `aria-label`; accessibility is weak.
- No upload progress beyond a boolean “processing” state; no cancel.
- No duplicate-file warning; uploading the same file twice creates two records.
- No confirmation/undo for delete beyond the custom modal.
- The import card’s entire surface is a transparent file input; accessible but unconventional.

### 3.6 Security

| Issue | Evidence | Impact |
|---|---|---|
| `webSecurity: false` | `electron/MyApp/main.js:46` | Disables same-origin/CORS protections in a renderer that parses untrusted PDF/PPTX content |
| No CSP | `index.html` has no `Content-Security-Policy` | Remote scripts/styles/fonts are not restricted |
| Google Fonts fetched | `src/vendor/studyhelper.css:1`; verified requests to `fonts.googleapis.com` and `fonts.gstatic.com` | Privacy/offline contradiction; supply-chain surface |
| PDF worker from CDN | `studyhelper-bundle.js:39` | External code/config; fragile under CSP/offline |
| No `will-navigate` guard | `electron/MyApp/main.js` | Remote navigation could retain preload privileges |
| Allowed non-http(s) window opens | `setWindowOpenHandler` returns `allow` by default | Could open unexpected schemes |
| Preload exposure | `preload.js` | Minimal and appropriate; no Node API leakage |
| `nodeIntegration: false`, `contextIsolation: true` | `main.js:44-45` | Good baseline |

`npm audit` reports **12 vulnerabilities**: 1 critical, 3 high, 8 moderate. The critical is transitive `shell-quote`; most findings are in the build toolchain (`electron-builder`/`app-builder-lib`/`@electron/get`) rather than runtime app code. They still matter for CI/build supply chain.

### 3.7 Packaging and maintainability
- Root `electron/main.js`, `launch.js`, and `preload.js` are absent; `electron/MyApp/*` is a stale v1.0.0/Electron-31 duplicate with its own `dist/`. The packaged asar still contains the missing files, hash-identical to the MyApp copies, so the shipped exe may work while current source cannot rebuild it.
- The app has no readable source: `src/main.jsx` imports a prebuilt 689 KB minified bundle. `jimp`, `png-to-ico`, and `rcedit` appear unused; icons/bundles are duplicated across `src`, `MyApp`, and build outputs.
- Vite warns about CJS config and direct `eval` (`studyhelper-bundle.js:8474:24`, pdf.js internals); the 688.72 kB chunk has no splitting. `app.asar` contains `dist/icon.ico` but not `public/icon.ico`, so `defaultIconPath` is missing in packaged builds. README is stale and corrupted.

### 3.8 Findings register

| ID | Severity | Finding | Evidence | Impact |
|---|---|---|---|---|
| F-01 | 🔴 Critical | Electron entry points missing; source cannot run/build reliably | `package.json:6,12`; no `electron/main.js`/`launch.js`; `node electron/launch.js` fails | Dev workflow and reproducible packaging broken |
| F-02 | 🔴 Critical | Quiz generation returns 0 for realistic content | `studyhelper-bundle.js:27,37`; E2E notice; 9/9 type variants returned 0 | Core feature unusable |
| F-03 | 🔴 Critical | Empty/partial answers accepted | `studyhelper-bundle.js:30`; `checkAnswerMatch('','Nucleus')='close'`; `checkOutputMatch('cat','bat')='close'` | False correctness; broken assessment |
| F-04 | 🔴 Critical | Fill-in-blank leaks answer; T/F grammar corrupt | `studyhelper-bundle.js:19,22`; generated examples | Quiz content invalid |
| F-05 | 🟠 High | Result percentage hard-coded 100% | `studyhelper-bundle.js:38` | Misleading performance report |
| F-06 | 🟠 High | `quizType` ignored; 30-question cap; 50-question claim | `studyhelper-bundle.js:37-38` | Feature contract broken |
| F-07 | 🟠 High | Quiz history write-only | `saveQuizResult`; no read path | Results cannot be reviewed |
| F-08 | 🟠 High | IndexedDB errors swallowed; full base64 stored; orphans | `studyhelper-bundle.js:30,39,42` | Silent data loss, quota risk, stale data |
| F-09 | 🟠 High | `webSecurity:false`, no CSP, remote fonts/worker | `main.js:46`; `index.html`; CSS `:1`; bundle `:39` | Security/privacy/offline weakness |
| F-10 | 🟠 High | PDF viewer eager-renders all pages and re-renders on zoom | `studyhelper-bundle.js:15` | Freezes/memory blow-up on large PDFs |
| F-11 | 🟠 High | No tests, lint, typecheck, CI | `package.json:8-15`; commands fail | No regression safety |
| F-12 | 🟠 High | Minified 689 KB bundle is the only source | `src/main.jsx`; vendor bundle | Maintainability/repairability severely limited |
| F-13 | 🟢 Medium | Search excludes document content | `studyhelper-bundle.js:8` | “Search by keyword” is partial |
| F-14 | 🟢 Medium | Theme resets; mojibake; weak ARIA | `studyhelper-bundle.js:38,45`; README | Polish/accessibility issues |
| F-15 | 🟢 Medium | Stale nested MyApp package/build/version | `electron/MyApp/package.json`; `dist/` | Confusion, bloat, wrong deps |
| F-16 | 🟢 Medium | 12 npm audit findings (1 critical transitive) | `npm audit` | Build supply-chain risk |
| F-17 | 🟢 Medium | PPTX only shows first image per slide | `studyhelper-bundle.js:15` | Visual content loss |
| F-18 | 🟢 Medium | Dead matchmaking branch; no generator | `studyhelper-bundle.js:20,38` | Claimed quiz type absent |

---
## Phase 4 — Real Testing

Environment: Windows/PowerShell 5.1, Node v24.21.0, Microsoft Edge headless with fresh temp profiles.

### 4.1 Build

```text
npm run build
✓ 7 modules transformed.
dist/index.html                   0.81 kB │ gzip:   0.43 kB
dist/assets/index-DKkd3fOo.css    5.55 kB │ gzip:   1.78 kB
dist/assets/index-aPFNPjiC.js   688.72 kB │ gzip: 201.29 kB
✓ built in 458ms
```

Warnings:
- ESM syntax in CJS-loaded config (`vite.config.js:1`).
- Direct `eval` at `src/vendor/studyhelper-bundle.js:8474:24`.
- Chunk >500 kB; no code splitting.

### 4.3 Electron launch

```text
node electron/launch.js
Error: Cannot find module '...\electron\launch.js'
```

`package.json:6` also points to the absent `electron/main.js`. This is a source/packaging regression, not a runtime guess.

### 4.4 Browser smoke tests

**Empty app**
- Dev server returned 200; bundle returned 200 / 2,823,224 bytes.
- Headless Edge rendered: `StudyHelper Desktop`, `Your Study Library`, `No Documents Found`, `Import`.
- `Generate Quiz` correctly absent with an empty library.

**Seeded document**
- Seeded IndexedDB with a plausible 8-line biology document.
- Library card appeared with `Read File` and `Generate Quiz`.
- Clicking `Generate Quiz` showed the “not enough unique information” notice.

**Real PPTX upload**
- Generated a valid minimal PPTX with 2 slides / 8 definitions and uploaded via the real file input using CDP.
- Result: `biology_upload`, `2 Pages/Slides`, `2 KB`.
- `Read File` opened the viewer and displayed both slides and all definitions.
- `Generate Quiz` again showed the notice.

**Real PDF upload**
- Generated a valid 1-page PDF with 4 definitions and uploaded it.
- Result: `biology_upload`, `1 Pages/Slides`, `1 KB`.
- `Read File` showed `Page 1`, `1 of 1`, and the PDF canvas rendered.
- PDF parse also succeeded with CDP network emulation set to offline.

**External network**
- On plain page load, Edge requested:
  - `https://fonts.googleapis.com/css2?...Outfit...Plus+Jakarta+Sans...`
  - `https://fonts.gstatic.com/s/outfit/v15/...woff2`
- This contradicts “100% offline” as a strict claim, although font fallback does not break core functionality.

### 4.5 Node harness results

The actual bundled functions were extracted to `%TEMP%\opencode\quizlogic.js` and tested with Node:

```text
is_a defs=2 sentences=5 concepts=0 generated=0
refers defs=1 sentences=3 concepts=1 generated=0
colon defs=4 sentences=1 concepts=0 generated=0

mixed/random/multiple_choice/true_false/identification/
fill_in_blank/essay/math_solving/programming => all 0

Without auditSourceGrounding:
generated=6
types=fill_in_blank,identification,true_false
```

The no-audit output confirmed the answer-leak and grammar defects shown above.

### 4.6 Test coverage / limitations

No `test`, `lint`, or `typecheck` script; no test/spec files, coverage config, or CI. pytest is N/A (no Python). Bundle line references are physical lines in a 46-line file. Upload tests used minimal synthetic files, not real lecture decks. The packaged exe was not visually validated; the broken source path was audited. `npm audit` includes build-time findings and does not prove runtime exploitability.

---
## Phase 5 — Prioritized Action Plan

> **No implementation has started. This is the approval gate.** Estimates are rough and assume the current minified bundle is patched in place; recovering readable source would change estimates.

### P0 — Must fix before calling this usable

| ID | Fix | Files | Effort | Validation |
|---|---|---|---|---|
| P0-1 | Restore root Electron entry points and packaging: move/copy `electron/MyApp/main.js`, `launch.js`, `preload.js` to `electron/`; fix icon path to a packaged asset; remove stale nested copy from build; align versions | `package.json`, `electron/*`, build config | 0.5–1 day | `npm run electron:dev`; `npm run build:exe`; launch exe; verify window icon |
| P0-2 | Replace exact-substring grounding with term/definition token-overlap grounding; allow paraphrased questions; ensure typical documents produce a non-zero quiz | `studyhelper-bundle.js:27,37` | 1–2 days | Unit fixtures: 3 document styles each produce ≥10 valid questions; no 0-result notice |
| P0-3 | Reject empty/whitespace answers; require exact/fuzzy matches only for sufficiently long answers; fix output matching; add tests | `studyhelper-bundle.js:30`; quiz Enter handler `:38` | 0.5 day | Empty cannot submit; `cat`/`bat` wrong; `Nucleus` exact accepted |
| P0-4 | Fix definition extraction and builders: no answer in prompt; grammatically valid T/F; no self-revealing fill-ins; ensure each generated question is answerable | `studyhelper-bundle.js:18,19,22,26` | 1 day | Golden-output tests for all question types; manual review of 20 questions |

### P1 — High-value correctness/security

| ID | Fix | Files | Effort | Validation |
|---|---|---|---|---|
| P1-1 | Quiz integrity: honor `quizType`; compute real percentage; persist actual type; reconcile 50 vs 30; add quiz-history read/UI or remove the claim | `studyhelper-bundle.js:37-38`; DB read | 1–2 days | E2E: choose type, answer wrong, see correct %; history reloads |
| P1-2 | Data integrity/storage: stop swallowing DB errors; strip base64 after parse or store Blobs; add file-size/quota limits; delete associated quizzes; add duplicate detection | `studyhelper-bundle.js:30,39,42` | 1–2 days | Failure injection shows error; delete removes quizzes; quota handled |
| P1-3 | Security/offline: remove `webSecurity:false`; add CSP; bundle fonts/PDF worker locally; add `will-navigate` guard; restrict external schemes | `electron/MyApp/main.js`, `index.html`, CSS, bundle | 1 day | No external requests; app works offline; CSP blocks unexpected origins |
| P1-4 | PDF viewer performance: lazy/virtual page rendering; cache rendered pages; destroy old PDF documents; avoid full re-render on zoom | `studyhelper-bundle.js:15` | 1–2 days | 100-page PDF opens without freeze; zoom action <200 ms |
| P1-5 | Add test/quality gates: Vitest or equivalent for quiz logic; Playwright for upload/viewer/quiz; lint/typecheck scripts; CI | `package.json`, new `tests/` | 1–2 days | `npm test`, lint, typecheck, E2E all pass |

### P2 — Maintainability and polish

| ID | Fix | Files | Effort | Validation |
|---|---|---|---|---|
| P2-1 | Recover readable React source or modularize the bundle into components/services | `src/` | 3–5 days | Source builds; behavior parity tests |
| P2-2 | Fix docs/UI encoding: README mojibake, stale claims, MyApp artifact, UI `ΓÇó` strings; add ARIA labels | `README.md`, `electron/MyApp/index.html`, bundle | 0.5–1 day | No mojibake; docs match commands |
| P2-3 | Dependency/toolchain cleanup: remove unused `jimp`/`png-to-ico`/`rcedit` if unused; address `npm audit`; fix Vite CJS warning; split chunks | `package.json`, `vite.config.js` | 0.5–1 day | Audit clean/policy-approved; build warnings reduced |
| P2-4 | UX improvements: persist theme; content search; duplicate warning; error boundary; first-image-only PPTX fix | bundle/App/Library/Viewer | 1–2 days | Manual UX checklist; reload preserves theme; content search works |

**Recommended order:** P0-1 → P0-2 → P0-3 → P0-4 → P1-1 → P1-2 → P1-3 → P1-4 → P1-5 → P2 items.

**Approval required:** Select one item (or a small batch) to implement first. No source changes should be made until that selection is confirmed.

---

## Appendix — Evidence Artifacts

Temporary harnesses: `%TEMP%\opencode\quizlogic.js`, `test_logic.js`, `debug_variants.js`, `debug_noaudit.js`, `cdp_upload.js`, `cdp_viewer.js`, `cdp_pdf.js`, `cdp_pdf_offline.js`, `cdp_net.js`.

Minified bundle line numbers are physical lines; the file has only 46 lines.

| Symbol / area | Location |
|---|---|
| Schema validation, definitions, builders | `src/vendor/studyhelper-bundle.js:17-27` |
| DB helpers, answer matching, save/delete | `:30` |
| Grounding, `QuizContainer`, 30 cap, 100% | `:37-38` |
| PDF parser/worker, PPTX parser | `:39`, `:42` |
| App/Library/PDF viewer | `:45`, `:8`, `:15` |
| Google Fonts import | `src/vendor/studyhelper.css:1` |
| Electron main / `webSecurity:false` / icon path | `electron/MyApp/main.js:46`, `:7` |
| Root entry/dev scripts | `package.json:6,12` |

## Phase 6 - Rewrite Plan (Option C) & Progress Log

**Approved approach:** incremental rewrite in JavaScript + JSDoc (no TypeScript). The existing minified bundle remains the running UI and reference until the final swap in Task 10. Source recovery was ruled out in Phase 3.5.

### Scope and order

| Task | Module | Scope |
|---|---|---|
| 0 | Tooling + Electron entry | Vitest/RTL/fake-indexeddb setup; root `electron/main.js`, `preload.js`, `launch.js`; scripts; static entry test |
| 1 | `src/lib` | IDs, Blob/dataURL helpers, formatters |
| 2 | `src/quiz/scoring` | Empty-answer rejection, exact/fuzzy rules, real percentages |
| 3a | `src/db/schema.js` + migration | DB v3 stores (`documents`, `files`, `quizzes`); v2 -> v3 copies inline base64 to Blob files while retaining the base64 until explicit cleanup; sets `hasFile`; legacy `getFile()` read path |
| 3b | `src/db/files.js` | Blob save/read/delete store + legacy base64 fallback |
| 3c | `src/db/documents.js` + `errors.js` | CRUD, `listDocuments`/`getDocument` strip Blobs and legacy base64, `updateDocumentTitle` rejects missing ids with `DbError`, atomic cascade delete |
| 3d | `src/db/quizzes.js` | Save/list/get/deleteByDoc; all failures reject with `DbError` |
| 4 | `src/quiz/extraction` | Sentences, definitions, educational/metadata filters |
| 5 | `src/quiz/builders` | `multipleChoice`, `trueFalse`, `fillBlank`, `identification`, `matchmaking` only |
| 5.5 | `src/quiz/builders` | Reference-quality prompts/distractors, topic balancing, enumeration + accepted-answer scoring |
| B | `src/ai` (planned) | Optional local AI hybrid; plan only, no implementation yet |
| 6 | `src/quiz/validation` | Schema checks, source grounding, answer-leak detection, near-duplicate removal |
| 7 | `src/quiz/engine` + `random` | Mode/count honoring, no 30 cap, seeded RNG, dedupe |
| 8 | `src/parsers` | PDF/PPTX parsing, Blob output, local PDF worker |
| 9 | `src/components` | Mode picker, quiz container/results/history, error states |
| 10 | Final swap | `src/main.jsx` -> new `AppShell`; bundle retired as reference |

**Deferred (later):** `essay`, `math_solving`, and `programming` builders are out of scope for this rewrite and remain only in the legacy bundle. They are marked **Later** in the fix register.

### Bug mapping retained

- **F1** fake 100% -> Task 2 + Task 9
- **F2** fill-in-blank answer leak -> Task 5
- **F3** empty-answer validation -> Task 2
- **F4** mode picker -> Task 7 + Task 9
- **F5** 30-question cap -> Task 7
- **F6** write-only quizzes store -> Task 3 + Task 9
- **F7** cascade delete -> Task 3
- **F8** base64 storage -> Task 3 + Task 8
- **F9** swallowed DB errors -> Task 3
- **E1** broken root Electron entry -> Task 0
- **E2** dead matchmaking UI -> Task 5 + Task 9
- **E3** true/false grammar -> Task 5
- **E4** CDN assets/offline claim -> Task 8 (and later CSS)
- **E5** duplicate IPC registration -> Task 0

### Progress log

| Date | Task | Status | Evidence |
|---|---|---|---|
| 2026-10-21 | Baseline | Done | `git init`; baseline commit `f979f0c` |
| 2026-10-21 | Task 0 | Done | Vitest 5 + RTL + fake-indexeddb; 5 entry tests pass; `npm run build` passes; `electron:dev` smoke launched main/renderer against `localhost:5173` |
| 2026-10-21 | Task 1 | Done | `src/lib` IDs, Blob/data URL helpers, formatters; 36 lib tests pass (41 total); `npm run build` passes |
| 2026-10-21 | Task 2 | Done | `src/quiz/scoring` exact/close/wrong matching, empty-answer rejection, safe percentages; 25 scoring tests pass (66 total); `npm run build` passes |
| 2026-10-21 | Task 3a | Done | DB v3 schema + non-destructive v2 -> v3 migration; base64 retained, `hasFile` set; PDF/PPTX MIME + byte-for-byte Blob checks; malformed data URL logged without crash; reopen has no duplicate files; 6 migration tests pass (72 total); `npm run build` passes |
| 2026-10-21 | Task 3b | Done | `files.js` Blob save/get/delete with metadata + MIME fallback; legacy data URL and raw-base64 fallback; malformed legacy data logs and returns null; 8 file tests pass (80 total); `npm run build` passes |
| 2026-10-21 | Task 3c | Done | `documents.js` CRUD + `DbError`; list/get strip Blobs and large legacy base64; title update rejects missing ids; cascade delete in one transaction with forced-error rollback test; 5 document tests pass (85 total); `npm run build` passes |
| 2026-10-21 | Task 3d | Done | `quizzes.js` save/get/list/deleteByDoc; real score/maxScore/percentage + actual mode; docId/createdDate indexes with newest-first limit; missing document and forced read/write failures reject with `DbError`; 7 quiz tests pass (92 total); `npm run build` passes |
| 2026-10-21 | Task 4 | Done | Sentence/definition extraction handles bullets, is/are/refers to/is defined as/colon forms, and filters author/slide/date/thank-you/question metadata; 4 lecture fixtures including the 8-sentence PPTX regression; yields 12 biology, 12 CS, 7 slide, and 8 PPTX facts; deterministic; 25 extraction tests pass (117 total); `npm run build` passes |
| 2026-10-21 | Task 5 | Done | Seeded builders for multiple-choice (4 unique choices), true/false (grammatical statements + different-term false source), fill-in-the-blank (`_____`, no answer leak), identification (answer absent, <=8 words), and matchmaking (4-6 pairs with valid pairId mappings); insufficient input returns `null`; 12 builder tests pass (129 total); 1,224 outputs across 4 fixtures x 51 seeds validated with 0 failures; manual sample review done; `npm run build` passes |
| 2026-10-21 | Task 5.5 | Done | Reference-quality upgrade: topic-aware grouping/balancing; definition/purpose/NOT multiple-choice with grammatical-parallel choice filtering; true/sibling/attribute/negation true-false; source-sentence cloze; natural identification prompts with accepted singular/plural/acronym answers; 5 matching items + 3-4 same-topic distractors; enumeration only from explicit type/level/step lists, with order-insensitive partial credit; accepted-answer and composite scoring (including the interview regression); builder utilities split into modules under 500 lines; 151 tests pass; `npm run build` passes |
| 2026-10-21 | Part B plan | Done | Added local AI hybrid roadmap to this report: runtime, four-channel IPC, model registry/hardware, module layout, question envelope, prompts, grounding/validation/repair, fallback/cancel/timeouts, security, tests, and B1-B8 checkpoints. No AI code, dependency, model, or UI added. |
| 2026-10-21 | Task 6 | Done | `src/quiz/validation` schema checks for all six types, exact normalized source grounding, answer support, phrase-boundary leak detection, and Jaccard near-duplicate removal with first-item retention; `validateQuestions` rejects invalid items then dedupes with original indexes; 245 generated questions across 4 fixtures x 10 seeds pass with 0 invalid; 22 validation tests pass (173 total); `npm run build` passes. |
| 2026-10-21 | Task 6 verify | Done | Focused rejection coverage added for casing/plural answer leaks, fabricated source terms, missing MCQ answers, and mismatched matching `pairId`; matching answer options now reject a valid-but-wrong item id via `option_pair_mismatch`; 22 validation tests and 183 total tests pass; `npm run build` passes. |
| 2026-10-21 | Task 7 | Done | `src/quiz/engine` adds `generateQuiz(document, { mode, count, seed })` with mixed and single modes, 50-question default, no 30 cap, deterministic seeds, topic-balanced selection, exact pre-dedupe plus `validateQuestions`, 1-2 matching, enumeration only when available, and no padding; the 8-sentence PPTX fixture yields 10/10 valid mixed questions; 11 engine tests pass (185 total); `npm run build` passes. |
| 2026-10-21 | Task 7.5 | Done | Selection now limits each source fact to one selected question by default and permits a second use only after a full first-use pass leaves a shortfall; text reveal checks block a used fact from appearing as `term + definition` in another prompt/statement, including true-statement/fill/identification conflicts; cross-question leakage regression covers 10 seeds; 185 total tests pass; `npm run build` passes. |
| 2026-10-21 | Task 8 | Done | `src/parsers` adds `parsePdf`, `parsePptx`, and `parseFile`; PDF uses pdfjs-dist with a Vite-bundled local worker and no CDN; PPTX uses JSZip, numeric slide order, title topics, full text, and every slide relationship image as a Blob; clear `ParserError` codes cover unsupported, encrypted, corrupt, and slide-less files; programmatic fixtures exercise both formats and parse-to-quiz integration; 10 parser tests and 195 total tests pass; `npm run build` passes. |

### Task 5.5 reference-quality decisions

- Reference quiz: local school PDF extracted to `tests/fixtures/reference/se2-long-quiz.txt`; the `tests/fixtures/reference/` directory is gitignored.
- Topic metadata: headings and `Slide N:` titles become `topic`; builders group and balance by topic.
- Multiple-choice: definition, purpose/role, and `NOT` variants. Distractors stay in the same topic, avoid answer/question-term leakage, prefer similar length, and must share the correct answer's grammatical shape (base verb, gerund, infinitive, noun phrase, or third-person verb). Purpose clauses reject mutable/passive properties such as `can be changed`. Definition prompts use `What is` or `What are` according to the term's number.
- True/false: true, same-topic sibling, attribute swap (`states as arrows...`), and lexical/auxiliary negation. Cross-topic distractors are rejected.
- Fill-in-the-blank: blanks a key term inside a complete source statement; colon headings and the old `_____ is <definition>` template are rejected.
- Identification: natural prompts, display capitalization, accepted answers include singular/plural, hyphen/space, parenthetical/full-form, and acronym variants.
- Matching: five descriptions plus 3-4 same-topic extra terms; requires at least eight unique terms, so `lecture-slides.txt` returns `null` by design.
- Enumeration: only explicit `N types/levels/steps of X` sentences produce questions. The previous topic key-term fallback is disabled; inputs without an explicit list return `null`. Scoring is order-insensitive and awards partial credit.
- Scoring: accepted-answer arrays, acronym equivalence, singular/plural token-set composites, and enumeration `earned`/`maxScore`. The regression `Closed interviews and open interviews` is accepted for `Closed and Open Interview`.
- Current limitation: `NOT` multiple-choice requires at least two topics with three terms each; single-topic fixtures do not produce that variant.
- `NOT` prompt wording is now `Which of the following is NOT related to <Topic>?`.

### Task 6 validation decisions

- Public API: `validateSchema`, `validateGrounding`, `validateLeaks`, `validateQuestion`, `validateQuestions`, `findNearDuplicates`, `removeNearDuplicates`.
- `validateQuestion(question, { sourceText })` combines schema, leak, and grounding checks. A non-empty `sourceText` is required for grounding.
- Schema checks are type-specific: four unique MCQ choices with one correct index and matching answer; boolean true/false with `prompt === statement`; exactly one fill blank plus accepted answers; identification accepted answers; enumeration answers/items one-to-one with `partialCredit`; matchmaking item/pair/option integrity and 3-4 distractors. Matching answer options must point to the item with the same term, so a valid-but-wrong `pairId` is rejected.
- Grounding normalizes case, Unicode quotes/dashes, and whitespace, then requires source anchors (`quote`, `term`, `definition`, `statement`) to appear in the source. Answers must appear in the source; when `source.quote` exists, answers must also appear in that quote.
- Leak detection uses word-boundary phrase matching, so `Cell` does not match `cellular` or `cells` accidentally. It checks prompts, blanks, matching descriptions, and that exactly one choice matches the answer.
- Near-duplicate removal uses prompt/answer/content token Jaccard similarity, exact normalized prompt/answer keys, matchmaking item overlap, and strips generic `choose/select ... answer` boilerplate. The first occurrence is kept.
- `validateQuestions` validates first, rejects invalid items, then dedupes accepted items. Rejections include the original index, reason (`invalid` or `duplicate`), error code, and `duplicateOf` for duplicates. `dedupe: false` returns all schema/grounding/leak-valid questions.
- The Task 7 engine passes parsed document text into `validateQuestions` and consumes only the filtered, deduplicated lists.
- Evidence: 245 generated questions across 4 fixtures x 10 seeds accepted with 0 invalid; 22 validation tests; rejection checks cover casing/plural leaks, fabricated terms, missing MCQ answers, and mismatched matching `pairId`; 183 total tests; `npm run build` passes.

### Task 7 engine decisions

- Public API: `generateQuiz(document, { mode, count, seed })`. Defaults are `mode: 'mixed'`, `count: 50`, and `seed: 1`.
- Inputs may be raw text, a stored document record with `parsedText`, or a slide record; slide `title`, `content`, and `lines` are the fallback source.
- Modes: `mixed`, `multiple_choice`, `true_false`, `fill_in_blank`, `identification`, `matchmaking`, and `enumeration`. Common aliases such as `mcq`, `tf`, `fill`, `matching`, and `all` are accepted.
- Candidate generation rotates across document topics, uses per-attempt deterministic seeds, performs a cheap exact-content pre-dedupe, then runs the shared `validateQuestions` schema/grounding/leak/near-duplicate pipeline.
- Mixed composition targets roughly 8% identification, 10% fill-in-blank, 1-2 matching questions, one enumeration only when the source explicitly lists items, and splits the remainder between multiple-choice and true/false. Validated MCQ/TF candidates backfill deficits from unavailable optional types.
- Matching and enumeration are never forced when the source cannot support them. Single-type modes only return their requested type.
- Selection keeps topic counts level across the final set, then applies a deterministic seeded shuffle. The same document, mode, count, and seed always produce the same quiz and IDs.
- Shortfalls return fewer questions and a clear message; no low-quality or invented questions are padded. Empty text, unknown modes, invalid counts, and unusable content also return explicit messages with an empty list.
- The 8-sentence PPTX regression yields 10/10 valid questions across multiple-choice, true/false, identification, and matching. Optional fill-in-blank and enumeration questions appear only when the selected set can support them without a fact conflict.
- Evidence: the 50-question default and a 35-question request both return exactly the requested count for the combined fixture text; 11 engine tests; 185 total tests; `npm run build` passes.

### Task 7.5 cross-question leakage decisions

- Each question exposes its source facts: `source.term`/`source.definition` for single-answer types and `items[].answer`/`items[].description` for matching.
- `selectQuestions` tracks normalized fact keys and usage counts across the final set. Every fact is limited to one selected question by default.
- If the first full selection pass leaves fewer than the requested count, a second pass may reuse a fact once more. If the pool is still short, the engine returns fewer questions with the existing message and never pads.
- Cross-question reveal checks run in both directions: a candidate cannot reveal a selected fact, and a selected question cannot already reveal a candidate fact. A fact is treated as revealed only when the question text contains both its term and its definition.
- This blocks true-statement/fill-in-blank and true-statement/identification conflicts for the same fact. False-sibling true/false statements do not block a definition question because they do not present the correct term/definition pair.
- Topic balancing and deterministic seeded ordering remain in effect after fact filtering.
- Evidence: the 8-sentence fixture at count 10 produces no cross-question fact reveal across seeds 0-9; each fact is used once at count 20 and at most twice at count 35 on the combined fixture; 11 engine tests; 185 total tests; `npm run build` passes.

### Task 8 parser decisions

- Public API: `parsePdf(blob)`, `parsePptx(blob)`, and `parseFile(file)`, with `ParserError` and stable error codes.
- Both parsers return the original `blob`, `parsedText`, `pageCount`, and `slides`. PDFs return an empty `slides` array and keep page text in document order.
- PDF loading uses the legacy pdfjs build under Node and the browser build in the renderer. The worker is imported through Vite as a local `?url` asset, so no CDN or network fetch is required.
- PDF text extraction joins page text with blank lines, preserves line boundaries when pdfjs reports them, and returns the real page count.
- PPTX loading uses JSZip. Slide XML files are sorted by numeric slide number, paragraph text is extracted in order, and the first short non-sentence line becomes the slide title/topic. `parsedText` uses `Slide N: title` lines recognized by the topic extractor.
- All image relationships for each slide become `slide.images` Blobs with the correct MIME type. Multiple images per slide are retained; no base64 data URLs are stored in parser output.
- Error mapping distinguishes unsupported extensions (`.ppt`, `.docx`), encrypted/OLE PowerPoint containers, damaged PDF/PPTX data, and presentations with no slides. Messages are user-facing.
- Programmatic fixtures cover multi-page PDF text and two-slide PPTX text, multiple images, title topics, dispatcher behavior, corrupt files, encrypted containers, and parse-to-`generateQuiz` integration.
- `tests/fixtures/real/` is gitignored. No real PDF/PPTX files were present in this workspace, so the optional real-fixture print-10 review was not run.
- Known limitations: scanned/image-only PDFs require OCR and return little or no text; PPTX slide titles use a first-line heuristic rather than layout metadata; only images referenced by slide relationships are returned.
- Evidence: 10 parser tests; 195 total tests; `npm run build` passes; an isolated parser library build emitted the local PDF worker asset successfully.


### Part B - Local AI Hybrid Roadmap (Plan Only)

**Status:** plan only. No AI dependency, model, IPC handler, or UI is added in this step. The deterministic builders remain the default and must stay independently usable.

#### Goals and non-goals

- **Goal:** optional local AI that improves coverage and natural wording when the rule-based builders cannot produce enough good questions.
- **Goal:** fully offline after an explicit model download. No cloud API, API key, account, or document upload.
- **Goal:** AI output is always schema-validated, grounded to the supplied text, and revalidated before it reaches the quiz engine.
- **Goal:** graceful rule-based fallback on every AI failure path.
- **Non-goal:** replacing deterministic scoring, validation, or the existing quiz flow.
- **Non-goal:** bundling model weights in the installer or running inference in the renderer.
- **Non-goal:** AI-generated essay/programming grading in the first iteration; math support is a guarded extension described below.

#### Runtime architecture

```text
renderer (existing UI)
  -> preload contextBridge (four narrow methods)
  -> Electron main process
  -> AI service (queue, timeout, cancel, validation, fallback)
  -> node-llama-cpp
  -> GGUF model under userData/models
```

- Inference runs only in the Electron main process. The renderer never imports `node-llama-cpp`, receives a model path, or performs network access for AI.
- AI is **off by default**. The user explicitly enables it and explicitly downloads a model.
- One generation job runs at a time. Additional requests wait in a small FIFO queue; the renderer can cancel by `requestId`.
- The model is loaded lazily, unloaded after an idle period (planned 5 minutes), and unloaded on app quit.
- Model files live under `app.getPath('userData')/models/<modelId>/`. Downloads use a temp file plus atomic rename, disk-space preflight, size verification, and SHA-256 verification.
- `node-llama-cpp` native binaries are marked `asarUnpack`; a packaged Windows smoke test is required before this is considered complete.
- No renderer CSP relaxation and no new remote asset loading.
- No telemetry. Document text stays on the machine.

#### IPC contract

Only these channels are exposed through preload. All payloads are validated in main; malformed payloads reject without starting work. There is no generic filesystem or model-path IPC.

| Channel | Direction | Payload | Result |
|---|---|---|---|
| `ai:status` | invoke | none | `{ enabled, model: { id, state, downloadedBytes, totalBytes }, runtime: { ramGb, cpuCores, gpu }, lastError }` |
| `ai:download-model` | invoke | `{ modelId }` | `{ requestId, started: true }`; progress is read via `ai:status` |
| `ai:generate` | invoke | `{ requestId, text, mode, count, topicHints? }` | `{ questions, meta: { provider, modelId, fallback, reason } }` |
| `ai:cancel` | invoke | `{ requestId }` | `{ cancelled: boolean }` |

- `requestId` must match a strict UUID/opaque-token format and is unique per operation.
- `mode` is an allowlist of supported builder modes; `count` is bounded (planned 1-30).
- `text` length is bounded; no renderer-supplied file paths are accepted.
- Generation and download progress never require a streaming channel in v1; the UI polls `ai:status`.
- IPC handlers verify the sender is the main application window and reject other frames.

#### Model registry and hardware selection

- Planned registry entries:
  - `qwen2.5-3b-instruct-q4_k_m`: about 2 GB, minimum 8 GB RAM, preferred for 8-12 GB systems or CPU-only inference.
  - `qwen2.5-7b-instruct-q4_k_m`: about 4.5 GB, minimum 16 GB RAM, preferred for 16 GB+ systems with a usable GPU backend.
- Registry fields: id, display name, GGUF filename, download URL, exact byte size, SHA-256, minimum RAM, license, quantization, context size.
- Model choice is a recommendation from detected total/free RAM, CPU cores, and available GPU backend; the user can choose another model only if the minimum RAM check passes.
- Verify the final model URL, checksum, and license at implementation time; do not hard-code an unverified mirror.
- If the machine cannot meet the minimum, AI stays unavailable and the deterministic path is used. No partial/low-memory model load is attempted.
- Models are never committed to git and never included in the app bundle.

#### Planned module layout

```text
src/ai/
  models.js          model registry, recommendation, size/checksum metadata
  hardware.js        RAM, CPU, GPU backend probe
  model-manager.js   download, resume, verify, delete, status
  provider.js        provider interface + node-llama-cpp adapter
  mock-provider.js   deterministic test provider (no native import)
  prompts.js         system/user prompt builders
  schemas.js         question envelope + per-type JSON schemas
  generation.js      queue, load/generate, parse, repair, fallback
  grounding.js       exact-quote and answer-support checks
  errors.js          typed AI errors mapped to fallback reasons
  ipc.js             main-process handlers and payload validation
```

- `provider.js` exposes `status()`, `load(modelId)`, `generate({ prompt, schema, signal, timeoutMs })`, and `unload()`.
- The native module is imported dynamically only inside the adapter. Unit tests and the renderer must run without the native dependency installed.
- `mock-provider.js` returns controlled valid/invalid/timeout fixtures so IPC, validation, fallback, and cancellation can be tested without a model.
- AI candidate questions use the same internal question shape as builders; AI does not get a separate scoring path.

#### AI question envelope

All AI output is one JSON object, constrained by JSON Schema and capped in size.

```json
{
  "schemaVersion": 1,
  "mode": "multiple_choice",
  "questions": [
    {
      "type": "multiple_choice",
      "prompt": "Which term matches this definition? ...",
      "topic": "Requirements",
      "source": {
        "quote": "An interview that uses predefined questions is a closed interview.",
        "topic": "Requirements"
      },
      "explanation": "The source defines a closed interview as using predefined questions.",
      "difficulty": "easy",
      "choices": [
        { "id": "a", "text": "Closed interview" },
        { "id": "b", "text": "Open interview" },
        { "id": "c", "text": "Requirements discovery" },
        { "id": "d", "text": "Layered architecture" }
      ],
      "correctChoiceId": "a",
      "acceptedAnswers": ["closed interview", "closed interviews"]
    }
  ]
}
```

- Type-specific required fields:
  - `multiple_choice`: exactly 4 unique choices, one `correctChoiceId`, no `all/none of the above`.
  - `true_false`: `statement`, boolean `answer`.
  - `identification`: `answer`, non-empty `acceptedAnswers`.
  - `fill_in_blank`: `prompt` with exactly one blank, `answer`, `acceptedAnswers`.
  - `matchmaking`: 5 `items` with descriptions/answers plus 3-4 same-topic `distractors`.
  - `enumeration`: explicit-list prompt, `answers`, `partialCredit: true`.
- Every question requires `source.quote` and a topic. Questions without a source quote are rejected.
- IDs are generated in main after validation; model-provided IDs are ignored.
- Text fields are plain text, length-capped, and HTML-stripped.

#### Prompt strategy

- **System prompt:** expert exam writer; use only the delimited source text; never add outside facts; every question must be answerable from its quote; return only schema-valid JSON; do not invent enumerations; distractors must be same-topic, plausible, and grammatically parallel.
- **User prompt:** mode, requested count, topic hints, exact output schema, and source text inside explicit delimiters such as `<<<SOURCE ... SOURCE>>>`.
- **Chunking:** split by extracted topic/section, cap chunks at roughly 1,200-1,500 words, and carry a one-sentence overlap. Keep topic labels and source indices with each chunk.
- **Examples:** small synthetic few-shot examples per mode, kept separate from school/reference content.
- **Decoding:** low temperature (planned 0.2), deterministic seed derived from request data, fixed context size, and a hard output-token cap.
- **Schemas:** prefer node-llama-cpp JSON-schema grammar/constrained output. If the installed version cannot enforce a schema, use prompt + parse + validate + one repair attempt; never accept unchecked prose.
- **Prompt injection:** source text is data inside delimiters; instructions inside the source must be ignored. Grounding validation is the final defense, not the prompt.
- **Enumeration:** the prompt must require an explicit `N types/levels/steps of X` sentence and a quote containing the list. Sources without one must yield no enumeration questions.
- **Math extension:** future computation questions require `problem`, `answer`, `tolerance`, and `workedSolution`; the model is never the authority for arithmetic. A deterministic evaluator recomputes the result and rejects mismatches.

#### Validation before acceptance

1. **Transport/schema:** parse JSON, enforce the envelope and per-type schema, cap counts and field lengths, reject unknown modes/types.
2. **Grounding:** normalize whitespace/case and require `source.quote` to be an exact substring of the supplied chunk. Reject fabricated or paraphrased quotes.
3. **Answer support:** the answer/term must occur in the quote; the correct choice must be supported by the quote; a true/false statement must be entailed by the quote; matching answers must occur in their descriptions' source text.
4. **Leakage:** no answer term in the prompt or blank, no question-term repetition in choices, no definition/answer pair leakage.
5. **Choice quality:** 4 unique choices, same topic, same grammatical shape as the correct answer, similar length, no meta options.
6. **Enumeration:** quote contains an explicit list marker and the item count; returned items match the quote items. Otherwise reject.
7. **Deduplication:** reject duplicates within the AI batch and against rule-based candidates using normalized prompt/answer keys.
8. **Language:** reject author/date/slide/thank-you/question metadata, empty prompts, duplicate choices, and malformed cloze.
9. **Repair:** on validation failure, retry once with concise validator feedback. A second failure drops the candidate; invalid candidates are never partially accepted.
10. **Reuse:** the deterministic validation layer from Task 6 remains authoritative for shape, grounding, and leakage checks.

#### Fallback, cancellation, and failure behavior

- AI is used only when enabled, a verified model is loaded, and the request passes preflight.
- Fallback to deterministic builders occurs when AI is disabled, the model is missing/corrupt, hardware is insufficient, load fails, generation times out, the request is cancelled, output fails validation after repair, or too few valid questions remain.
- Fallback is non-blocking and silent in the quiz flow. `meta.fallback` and `meta.reason` are returned for diagnostics/status, not shown as an error modal.
- Planned timeouts: model load 90 seconds, single generation 60 seconds, total operation 120 seconds. A watchdog aborts the native context on timeout.
- Cancellation aborts generation or download, releases the queue slot, and leaves the model/status consistent.
- If fallback also yields too few questions, the existing engine behavior applies; AI is not retried recursively.

#### Security and privacy

- Local-only inference; no document text, prompts, or results leave the machine.
- Only explicit model downloads use the network, from the registry URL, with checksum verification.
- No arbitrary paths from the renderer; `modelId` is an allowlist key.
- Native output is untrusted text: strip HTML, cap length, and never inject it as HTML.
- Reject IPC from non-main frames; validate all payloads at the boundary.
- Signed packaged-build smoke test for the unpacked native binary; no model download during install.
- Disk-space and write-failure handling are explicit; failed downloads do not leave a usable-looking partial model.

#### Test plan

- Unit tests: registry/recommendation, hardware probe, prompt construction, schema validation, grounding, leakage, dedupe, fallback selection, error mapping.
- Mock-provider tests: valid output per mode, invalid JSON, schema violations, fabricated quote, unsupported answer, timeout, cancel, partial batch, and insufficient valid output.
- IPC tests: payload allowlists, sender validation, request IDs, status polling, download/cancel, concurrent requests.
- Grounding negative tests: paraphrased quote, answer absent from quote, enumeration without an explicit list, math answer mismatch.
- Integration tests: AI disabled -> deterministic only; AI enabled with mock -> validated AI questions; AI failure -> deterministic fallback; cancellation -> no late result.
- Packaging test: native module loads from `asarUnpack`; mock provider remains the default in CI.
- The existing 151-test deterministic suite must remain green and must not require the AI dependency or a model.
- Manual evaluation: generate against the four fixtures and compare style/accuracy with the reference quiz; record pass rate and fallback reasons.

#### Planned subtasks and checkpoints

| Step | Work | Checkpoint |
|---|---|---|
| B1 | Finalize envelope/schema, grounding rules, validator fixtures, mock provider contract | Schema and negative tests pass with no native dependency |
| B2 | Model registry, hardware probe, model manager with mocked download/checksum/atomic rename | Status/download/cancel tests pass; no UI |
| B3 | Provider interface + mock provider; dynamic native adapter stub | AI service runs against mock; deterministic suite unchanged |
| B4 | Main IPC handlers, preload API, payload validation, queue/timeout/cancel | IPC contract tests and fallback test pass |
| B5 | Add optional `node-llama-cpp`, `asarUnpack`, packaged smoke test | Packaged app loads native module; model still external |
| B6 | Prompts, constrained generation, validation/repair, grounding, dedupe, fallback | All AI negative/positive tests pass with mock and one real local model |
| B7 | UI opt-in/status/download/progress/cancel/fallback note | Manual end-to-end review; no change to rule-based flow |
| B8 | Real-model benchmark/evaluation and tuning | Documented accuracy, latency, RAM, and fallback report |

- B1-B4 can be developed and tested without downloading a model.
- Adding the native dependency or a model requires explicit user approval at B5.
- No UI work starts before B4 and the validation/fallback gates pass.

#### Open decisions before implementation

- Confirm exact model IDs, download sources, checksums, and license terms.
- Confirm the `node-llama-cpp` version/Electron ABI and Windows GPU/CPU backends to ship.
- Decide whether 3B-only is the default distribution and whether 7B is opt-in.
- Decide whether model download progress needs a dedicated event channel or status polling is sufficient.
- Confirm the math evaluator scope and whether math questions remain deferred.
- Confirm the acceptable latency/quality thresholds on the minimum supported hardware.

#### Acceptance criteria for Part B implementation

- AI is optional, off by default, local-only, and never required for quiz generation.
- Every accepted AI question has an exact source quote and passes schema, grounding, leakage, shape, and dedupe checks.
- No fabricated quotes or unsupported answers reach the quiz engine.
- Every failure path returns deterministic questions or the existing insufficient-input behavior.
- Cancellation and timeouts leave no stuck queue or loaded model.
- Model weights are downloaded to `userData/models`, never bundled, and verified by checksum.
- No renderer network access or new CSP relaxation.
- Deterministic tests remain green without the AI dependency or model.


### DB layer summary

- `documents` (`keyPath: id`): document metadata, `parsedText`, `slides`, and `hasFile`; legacy `fileDataBase64` is retained but stripped from `listDocuments()` and `getDocument()`.
- `files` (`keyPath: docId`): one source Blob per document with MIME type, name, size, and timestamps; reads fall back to legacy data URL or raw base64.
- `quizzes` (`keyPath: id`): saved results with real score, maxScore, calculated percentage, and actual mode; `docId` and `createdDate` indexes support filtering and newest-first listing.
- Migration: v2 -> v3 is non-destructive. Inline files are copied into `files`, original base64 is retained, `hasFile` is set, malformed files are logged and skipped, and reopening does not duplicate records.
- Cascade and errors: document deletion removes the document, source file, and all matching quizzes in one transaction with rollback on failure; DB APIs reject with `DbError`.
- Pending: explicit legacy base64 cleanup after cutover, UI wiring to the new DB, Tasks 9-10 (components, final swap), and approval/implementation of the Part B local AI roadmap.

**End of report.** Rewrite in progress; see the progress log above.
