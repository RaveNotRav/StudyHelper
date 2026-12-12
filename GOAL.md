# StudyHelper Goal Contract & Exit Criteria

## 1. Built-In OpenRouter AI Generation with Multi-Key/Multi-Model Failover, Anti-Abuse Hardening & Offline Fallback
- Primary online quiz generation uses the lightweight built-in OpenRouter REST API (`nvidia/nemotron-3-ultra-550b-a55b:free` with automatic backup failover to `nvidia/nemotron-3.5-lightning:free` via native `fetch` in `src/quiz/engine/openrouter.js`) configured through `.env.local` (`VITE_OPENROUTER_API_KEY` + `VITE_OPENROUTER_BACKUP_API_KEY`, never committed to Git), with LRU caching, in-flight deduplication, sliding-window rate guarding, `redactSecrets()` error scrubbing, and automatic fallback to the deterministic offline engine (`generateQuiz()`) when offline, rate-limited (`429`), or on API errors.
- Production Electron builds disable DevTools inspection (`devTools: isDev` in `electron/main.js`), and zero secret tokens appear in any tracked file.
- No heavy local ML/LLM runtime packages or model weights are bundled in `package.json`.
- Mathematical parsing and problem-solving evaluation are executed using `mathjs` without ever invoking `eval()`.
- Brand tagline `"Turn Notes Into Knowledge"` appears in `src/components/Header.jsx` and `index.html`.

## 2. Exact Volume (30 Questions) & Always-Mixed Distribution
- For every real lesson document in `tests/fixtures/real/`, calling `generateQuiz(doc, { count: 30, mode: 'mixed', difficulty })` produces **exactly 30 valid questions** across all three difficulty levels (`easy`, `medium`, `hard`).
- Every 30-question quiz contains a balanced mix of the 4 core question types:
  1. `multiple_choice`
  2. `identification`
  3. `fill_in_blank`
  4. `true_false`
  5. Plus conditional `problem_solving` ONLY when mathematical formulas, equations, or quantitative examples are detected in the lesson.
- No other question types (such as legacy matchmaking or enumeration) appear in 30-question mixed quizzes.
- Pure conceptual lessons yield 0 `problem_solving` questions, while quantitative lessons include them in the balanced mix.

## 3. Strict 1-Word Identification Rule
- Every `identification` question across all difficulty levels MUST have a strictly single-word canonical answer (`answer.trim().split(/\s+/).length === 1`).
- Canonical answers consist solely of single words or single acronyms (e.g., `MVC`, `SRS`, `Agile`, `Validation`). No multi-word phrases, spaces, or slashes.
- Multi-word concepts are routed to `multiple_choice`, `fill_in_blank` (blanking a single key word), or `true_false`.

## 4. Difficulty Scaling Within Every Question Type
- The `difficulty` parameter (`easy`, `medium`, `hard`) scales cognitive complexity *within* every question type:
  - **Conceptual Types (`multiple_choice`, `identification`, `fill_in_blank`, `true_false`):**
    - `easy`: Direct recall of fundamental definitions and primary 1-word terms/acronyms; cross-section/cross-topic distractors and statement swaps.
    - `medium`: Purpose, relationship, and mechanism prompts; functional-role 1-word identification; related-topic distractors and swaps.
    - `hard`: Nuanced comparisons and distinguishing mechanisms; indirect 1-word identification; fine-grained same-category sibling distractors and entity swaps.
  - **Conditional `problem_solving`:**
    - Pure conceptual lessons: 0 `problem_solving` items.
    - Quantitative/formula lessons:
      - `easy`: 1-step direct formula substitution with whole numbers.
      - `medium`: Multi-variable substitution or unit conversion.
      - `hard`: Reverse algebraic variable solving or 2-step chained formulas.

## 5. Strictly Lesson-Grounded Answer Checking (`src/quiz/scoring/`)
- Conceptual answers are validated strictly against canonical terms, accepted aliases, and text extracted from the lesson with source attribution. No external general knowledge is accepted.
- Problem-solving and numeric answers are evaluated via `mathjs`, supporting:
  - Numeric equivalence (e.g., `0.5` == `1/2`, `50%` == `0.5`, `1,000` == `1000`).
  - Unit normalization and stripped whitespace.
  - Difficulty-based numeric tolerance:
    - `easy`: ±2%
    - `medium`: ±1%
    - `hard`: ±0.5%

## 6. Quality & Health Gates
- Full test suite (`npm test -- --run`) passes 100% with zero regressions, covering 1-word identification, difficulty scaling, math extraction/solving, and lesson-grounded scoring.
- Production build (`npm run build`) succeeds with zero errors.
- Real-document quality audit (`npm run quality:real` and `npm run verify:goal`) achieves **>= 98% clean** questions across 30 questions per real file:
  - Zero `short_prompt` (< 8 words or missing topic/section context).
  - Zero answer leaks in prompt text.
  - All `multiple_choice` items provide 4 distinct, parallel-structure, lesson-sourced options.
  - All `false` items in `true_false` use controlled entity/property swaps from the lesson (no naive `"not"` insertions).
  - Zero hardcoded file-specific rules or overfitting to fixture names.

## 7. Multi-Format Support (`.pdf`, `.pptx`, `.docx`, `.txt`) & 30-Question Default Guarantee
- `parseFile()` natively parses `.pdf`, `.pptx`, `.docx` (offline via `jszip`), and `.txt` while rejecting legacy binary `.ppt` and `.doc` formats with `ParserErrorCode.UNSUPPORTED_TYPE`.
- Realistic uploaded modules (including *Computer Architecture and Computer Organization* decks with title/cover slides, single-word topic headings, and factual predicate-verb statements) generate **30 valid questions** across all three difficulty levels (`easy`, `medium`, `hard`).

## 8. Unified In-App Study Material Viewer & Review-Only Pen/Highlighter Toolkit
- `src/components/DocumentViewer.jsx` converts all uploaded formats (`.pdf`, `.pptx`, `.docx`, `.txt`) into one standardized Unified Study Sheet layout inside the desktop shell (`src/AppShell.jsx`, opened via the `Study` button in `src/components/LibraryView.jsx`).
- The Pen, Highlighter, Eraser, Color Swatches, Undo, Clear Annotations, and Zoom controls render exclusively inside `DocumentViewer.jsx` (`activeView === 'reader'`) using normalized `0..1` HTML5 `<canvas className="study-annotation-canvas">` overlays persisted offline in `localStorage` under `studyhelper:annotations:${docId}` and cleaned up on document deletion.

## 9. Packaged Desktop Application Freshness (`StudyHelper.exe`)
- `dist-electron/win-unpacked/StudyHelper.exe` and `dist-electron/win-unpacked/resources/app.asar` MUST exist and be freshly built (`app.asar` mtime >= `dist/index.html` mtime), proving the packaged desktop executable contains the latest compiled build.
