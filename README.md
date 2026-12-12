# StudyHelper — Offline Personal Learning Suite

A lightweight, **100% offline** desktop and web study application built with **React 18**, **Vite**, **Electron**, **IndexedDB**, and a purely deterministic rule-based & symbolic-math (`mathjs`) quiz engine (**zero LLM or ML bloat**).

Upload your own PDF, PowerPoint (`.pptx`), Word (`.docx`), or plain-text (`.txt`) lecture materials to study them in a unified in-app viewer with review-only Pen & Highlighter annotations, or generate balanced, lesson-grounded quizzes with instant grading and source attribution.

---

## Key Features

- **30-Question Balanced Quiz Generation (`Mixed` & Single-Mode):**
  - **Multiple Choice:** 4 distinct, parallel-structure, lesson-sourced options.
  - **1-Word Identification:** Strictly single-word or single-acronym canonical answers (`answer.trim().split(/\s+/).length === 1`).
  - **Fill-in-the-Blank:** Contextual cloze statements blanking a single key term.
  - **True / False:** Controlled cross-concept / entity-property swaps from the same lesson (zero naive `"not"` insertion).
  - **Conditional Problem Solving (`mathjs`):** Automatically included only when quantitative formulas or equations are detected in the lesson (`0` items for purely conceptual lessons).
- **Difficulty Scaling Within Every Question Type (`Easy` / `Medium` / `Hard`):**
  - **Easy:** Direct recall, primary 1-word terms/acronyms, cross-section distractors, and 1-step direct formula substitution.
  - **Medium:** Purpose/relationship/mechanism prompts, functional-role identification, related-topic distractors, and multi-variable substitution.
  - **Hard:** Nuanced comparisons, distinguishing technical identification, same-category sibling distractors, and reverse algebraic variable solving.
- **Strictly Lesson-Grounded Grading & Attribution:**
  - Conceptual answers validated strictly against canonical terms and lesson-derived aliases with `sourceSpan` page/slide/topic attribution.
  - Symbolic/numeric evaluation via `mathjs` supporting numeric equivalences (e.g., `0.5` == `1/2` == `50%`) and difficulty-based tolerance (`Easy ±2%`, `Medium ±1%`, `Hard ±0.5%`).
- **Unified In-App Study Viewer & Review-Only Annotation Toolkit (`DocumentViewer.jsx`):**
  - Converts all uploaded `.pdf`, `.pptx`, `.docx`, and `.txt` files into one consistent, zoomable (`50%`–`200%`) study-sheet reading experience inside the desktop app.
  - Review-only Pen, Highlighter (semi-transparent multiply), Eraser, 5 color swatches, Undo, and Clear Annotations rendered on normalized `0..1` HTML5 `<canvas>` overlays persisted offline in `localStorage` (`studyhelper:annotations:${docId}`) and cleaned up automatically on lesson delete.
- **Offline Multi-Document Storage (IndexedDB v3):**
  - Persistent local library storing parsed lesson metadata, raw file `Blob`s, multi-document quiz selection, cascade delete, and full quiz attempt history.
  - Neumorphic light & dark theme UI (`src/vendor/studyhelper.css`) with native Electron frameless window controls.

---

## Architecture

```text
src/
├── AppShell.jsx                # Root application shell (library, quiz, results, history, theme)
├── main.jsx                    # React 18 entry point
├── components/
│   ├── Header.jsx              # Neumorphic header, saved files badge, theme & window controls
│   ├── LibraryView.jsx         # PDF/PPTX/DOCX/TXT upload, Study viewer launch, multi-select, delete
│   ├── DocumentViewer.jsx      # Unified Study Viewer + review-only Pen/Highlighter canvas toolkit
│   ├── QuizConfigModal.jsx     # Difficulty (Easy/Medium/Hard), count (default 30), and mode picker
│   ├── QuizRunner.jsx          # Interactive runner for all 5 question types + progress bar
│   ├── ResultsView.jsx         # Score summary, type breakdown, and sourceSpan review
│   └── HistoryView.jsx         # Saved quiz attempts from IndexedDB
├── db/
│   ├── schema.js               # IndexedDB v3 schema
│   ├── migration.js            # Non-destructive v2 -> v3 Blob migration
│   ├── documents.js            # Document CRUD + cascade delete
│   ├── files.js                # Binary Blob file store
│   ├── quizzes.js              # Quiz attempt history store
│   └── errors.js               # Structured DbError handling
├── parsers/
│   ├── index.js                # Unified parseFile() for PDF, PPTX, DOCX, and TXT
│   ├── pdf.js                  # Local pdfjs-dist worker parser + layout reconstruction
│   ├── pdf-layout.js           # Column/line reconstruction for PDF pages
│   ├── pptx.js                 # JSZip XML slide parser
│   ├── docx.js                 # Offline JSZip OOXML (.docx) parser + embedded media extraction
│   ├── common.js               # File validation & MIME helpers
│   └── errors.js               # ParserError codes
├── quiz/
│   ├── extraction/             # Definitions, enumerations, non-lesson exclusions, math formulas
│   ├── builders/               # MCQ, 1-word ID, Fill-Blank, True/False, Problem Solving, etc.
│   ├── validation/             # Schema, source grounding, leak detection, dedupe, quality checks
│   ├── engine/                 # Candidate generation, balanced selection, generateQuiz()
│   └── scoring/                # Lesson-grounded fuzzy/alias matching & mathjs tolerance scoring
├── lib/                        # Shared formatting, Blob, and ID utilities
└── vendor/
    └── studyhelper.css         # Neumorphic light/dark theme stylesheet
```

---

## Setup & Packaging

### Prerequisites
- Node.js 20+ and npm

### Development & Build Commands

```bash
# Install dependencies
npm install

# Start Vite web dev server
npm run dev

# Start Electron desktop app in dev mode
npm run electron:dev

# Build production web bundle (dist/)
npm run build

# Build & package Windows desktop executable (dist-electron/win-unpacked/StudyHelper.exe)
npm run build:exe
```

> **Note:** On Windows environments where `electron-builder` encounters file-locking during archive extraction, pass the local unpacked Electron binaries directly:
> ```bash
> npx electron-builder --win --config.electronDist=node_modules/electron/dist
> ```

---

## Supported Platforms (Windows & Android)

StudyHelper officially targets **Windows Desktop (Electron)** and **Android Phones & Tablets (Capacitor APK)** only. Automated builds run via [build-windows-android.yml](.github/workflows/build-windows-android.yml) on pushes to `main`, `v*` tags, and manual workflow dispatch.

### One-Time GitHub Actions Secret Setup
In your GitHub repository go to **Settings -> Secrets and variables -> Actions -> New repository secret** and add:
- `VITE_OPENROUTER_API_KEY` — Primary OpenRouter API key.
- `VITE_OPENROUTER_BACKUP_API_KEY` — Backup OpenRouter API key for automatic failover.

### Downloading Packaged Builds from GitHub Actions
1. Open the **Actions** tab -> select the latest **Build Windows & Android** workflow run.
2. Under **Artifacts**, download:
   - **`StudyHelper-Android-APK`** -> extract and install `StudyHelper-Android.apk` on your Android phone or tablet (enable *Install unknown apps* when prompted).
   - **`StudyHelper-Windows-Desktop`** -> extract `StudyHelper-Windows.zip` and launch `StudyHelper.exe`.

### Local Android Sync Commands
```bash
# Build production web assets and sync into android/
npm run android:sync

# Open the Android project in Android Studio
npm run android:open
```

---

## Verification Metrics

| Gate | Command | Result |
| :--- | :--- | :--- |
| **Unit & UI Integration Tests** | `npm test -- --run` | **257 / 257** tests passing across 24 test files |
| **Goal Contract Gate (Criteria 1–9)** | `npm run verify:goal` | **1,887 / 1,887** checks passing (`0` deficits) |
| **Real-Document Quality Audit** | `npm run verify:goal` | **450 / 450 (100.0%)** clean audited questions (`0` short prompts, `0` leaks, `0` naive negations) |
| **Desktop Executable Build** | `npm run build:exe` | Clean Vite bundle + packaged `dist-electron/win-unpacked/StudyHelper.exe` |
