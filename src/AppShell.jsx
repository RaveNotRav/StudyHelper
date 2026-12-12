import React, { useCallback, useEffect, useState } from 'react';
import { deleteDocument, listDocuments, saveDocument } from './db/documents.js';
import { saveFile } from './db/files.js';
import { listQuizResults, saveQuizResult } from './db/quizzes.js';
import { createDocumentId } from './lib/ids.js';
import { parseFile } from './parsers/index.js';
import { extensionOf, baseName } from './parsers/common.js';
import {
  generateQuiz,
  generateQuizWithOpenRouter,
  getConfiguredOpenRouterKeys,
} from './quiz/engine/index.js';
import { detectQuantitativeLesson } from './quiz/extraction/index.js';
import { scoreQuiz } from './quiz/scoring/index.js';
import { Header } from './components/Header.jsx';
import { LibraryView } from './components/LibraryView.jsx';
import { ANNOTATION_STORAGE_PREFIX, DocumentViewer } from './components/DocumentViewer.jsx';
import { QuizConfigModal } from './components/QuizConfigModal.jsx';
import { QuizGeneratingView } from './components/QuizGeneratingView.jsx';
import { QuizRunner } from './components/QuizRunner.jsx';
import { ResultsView } from './components/ResultsView.jsx';
import { HistoryView } from './components/HistoryView.jsx';

/**
 * Main StudyHelper application shell wiring React UI to IndexedDB,
 * document parsers, deterministic quiz engine, and scoring modules.
 */
export function AppShell() {
  const [theme, setTheme] = useState('light');
  const [activeView, setActiveView] = useState('library');
  const [documents, setDocuments] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [readerDocId, setReaderDocId] = useState(null);
  const [configDocIds, setConfigDocIds] = useState([]);
  const [configOpen, setConfigOpen] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [generatingMeta, setGeneratingMeta] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [activeQuiz, setActiveQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [scoredResult, setScoredResult] = useState(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const refreshData = useCallback(async () => {
    const [docs, quizzes] = await Promise.all([listDocuments(), listQuizResults()]);
    setDocuments(docs);
    setHistory(quizzes);
  }, []);

  useEffect(() => {
    refreshData().catch((err) => {
      setUploadError(err?.message || 'Failed to load saved library.');
    });
  }, [refreshData]);

  const handleUploadFiles = async (fileList) => {
    setUploading(true);
    setUploadError(null);
    try {
      for (const file of Array.from(fileList)) {
        const parsed = await parseFile(file);
        const docId = createDocumentId();
        const ext = extensionOf(file.name) || 'txt';
        const title = baseName(file.name) || file.name || 'Untitled Lesson';
        const hasMath = detectQuantitativeLesson(parsed.parsedText);

        await saveDocument({
          id: docId,
          title,
          fileName: file.name,
          fileType: ext,
          fileSize: file.size || parsed.blob?.size || 0,
          pageCount: parsed.pageCount || 1,
          slideCount: Array.isArray(parsed.slides) ? parsed.slides.length : 0,
          parsedText: parsed.parsedText,
          slides: parsed.slides || [],
          hasMath,
          uploadDate: new Date().toISOString(),
        });

        await saveFile({
          docId,
          blob: parsed.blob,
          fileName: file.name,
          fileType: ext,
        });
      }
      await refreshData();
    } catch (err) {
      setUploadError(err?.message || 'Could not parse uploaded file.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocument = async (docId) => {
    await deleteDocument(docId);
    try {
      window.localStorage.removeItem(`${ANNOTATION_STORAGE_PREFIX}${docId}`);
    } catch {
      // Ignore storage errors
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(docId);
      return next;
    });
    if (readerDocId === docId) {
      setReaderDocId(null);
      setActiveView('library');
    }
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    setHistory(await listQuizResults());
  };

  const handleToggleSelect = (docId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) {
        next.delete(docId);
      } else {
        next.add(docId);
      }
      return next;
    });
  };

  const openConfigForIds = (ids) => {
    setConfigDocIds(ids);
    setConfigOpen(true);
  };

  const handleGenerateQuiz = async ({ difficulty, count, mode, previewFallback = null }) => {
    const selectedDocs = documents.filter((d) => configDocIds.includes(d.id));
    if (selectedDocs.length === 0) return;

    const combinedText = selectedDocs
      .map((d) => d.parsedText || '')
      .filter(Boolean)
      .join('\n\n');

    const quizInput =
      selectedDocs.length === 1 ? selectedDocs[0] : { parsedText: combinedText };

    const buildDeterministicFallback = () => {
      let local = generateQuiz(quizInput, {
        mode,
        count,
        difficulty,
        seed: Date.now(),
        strictCoreMixed: mode === 'mixed',
        singleWordOnly: mode === 'mixed' || mode === 'identification',
      });

      if (local.questions.length < count) {
        const canReuseExactPreview =
          previewFallback &&
          previewFallback.mode === mode &&
          previewFallback.difficulty === difficulty &&
          Array.isArray(previewFallback.questions) &&
          (previewFallback.questions.length === count ||
            (mode !== 'mixed' && previewFallback.questions.length >= count));

        const fallback = canReuseExactPreview
          ? {
              ...previewFallback,
              questions: previewFallback.questions.slice(0, count),
              requestedCount: count,
              totalValidQuestions: Math.min(previewFallback.questions.length, count),
            }
          : generateQuiz(quizInput, {
              mode,
              count,
              difficulty,
              seed: 1,
              strictCoreMixed: mode === 'mixed',
              singleWordOnly: mode === 'mixed' || mode === 'identification',
            });
        if (fallback.questions.length >= local.questions.length) {
          local = fallback;
        }
      }
      return local;
    };

    let generated = null;
    const docTitle = selectedDocs.map((d) => d.title).join(' + ');
    const apiKeys = getConfiguredOpenRouterKeys();
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const useAI = Boolean(apiKeys.length > 0 && isOnline && combinedText);

    setConfigOpen(false);
    setGeneratingQuiz(true);
    setGeneratingMeta({ usingAI: useAI, count, difficulty, docTitle });
    setActiveView('generating');

    try {
      if (useAI) {
        try {
          const aiQuiz = await generateQuizWithOpenRouter(combinedText, {
            apiKeys,
            mode,
            count,
            difficulty,
            hasMath: selectedDocs.some((d) => d.hasMath),
          });
          if (aiQuiz.questions.length >= count) {
            generated = aiQuiz;
          } else if (aiQuiz.questions.length > 0) {
            const local = buildDeterministicFallback();
            const seen = new Set(aiQuiz.questions.map((q) => q.prompt.trim().toLowerCase()));
            const merged = [...aiQuiz.questions];
            for (const q of local.questions) {
              if (merged.length >= count) break;
              const key = q.prompt.trim().toLowerCase();
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(q);
              }
            }
            generated = { ...aiQuiz, questions: merged, totalValidQuestions: merged.length };
          }
        } catch {
          // Offline, rate-limited (429), or API error -> fall back cleanly to deterministic engine
          setGeneratingMeta((prev) => (prev ? { ...prev, usingAI: false } : prev));
        }
      } else {
        // Yield briefly so the waiting screen paints smoothly before synchronous offline generation
        await new Promise((resolve) => setTimeout(resolve, 350));
      }

      if (!generated) {
        generated = buildDeterministicFallback();
      }

      if (generated.questions.length > count) {
        generated = {
          ...generated,
          questions: generated.questions.slice(0, count),
          requestedCount: count,
          totalValidQuestions: count,
        };
      }

      setActiveQuiz({
        ...generated,
        docIds: selectedDocs.map((d) => d.id),
        docTitle,
      });
      setAnswers({});
      setScoredResult(null);
      setActiveView('quiz');
    } finally {
      setGeneratingQuiz(false);
      setGeneratingMeta(null);
    }
  };

  const handleAnswerChange = (questionId, value) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    const orderedResponses = activeQuiz.questions.map((q) => answers[q.id]);
    const scored = scoreQuiz(activeQuiz.questions, orderedResponses);
    setScoredResult(scored);
    setActiveView('results');

    const primaryDocId = activeQuiz.docIds?.[0];
    if (primaryDocId) {
      await saveQuizResult({
        docId: primaryDocId,
        docTitle: activeQuiz.docTitle,
        mode: activeQuiz.mode || 'mixed',
        difficulty: activeQuiz.difficulty || 'medium',
        score: scored.correct,
        maxScore: scored.total,
      });
      setHistory(await listQuizResults());
    }
  };

  const configDocuments = documents.filter((d) => configDocIds.includes(d.id));
  const readerDocument = documents.find((d) => d.id === readerDocId) || null;

  return (
    <div className="app-container">
      <Header
        activeView={activeView}
        onNavigate={setActiveView}
        documentCount={documents.length}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        quizActive={Boolean(activeQuiz)}
      />

      <main className="main-content">
        {activeView === 'library' && (
          <LibraryView
            documents={documents}
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onUploadFiles={handleUploadFiles}
            onDeleteDocument={handleDeleteDocument}
            onStudyDocument={(id) => {
              setReaderDocId(id);
              setActiveView('reader');
            }}
            onStartSingleQuiz={(id) => openConfigForIds([id])}
            onOpenSelectedQuizConfig={() => openConfigForIds([...selectedIds])}
            uploading={uploading}
            error={uploadError}
          />
        )}

        {activeView === 'reader' && readerDocument && (
          <DocumentViewer
            key={readerDocument.id}
            document={readerDocument}
            onBackToLibrary={() => setActiveView('library')}
            onStartQuiz={(id) => openConfigForIds([id])}
          />
        )}

        {activeView === 'generating' && (
          <QuizGeneratingView
            usingAI={Boolean(generatingMeta?.usingAI)}
            count={generatingMeta?.count ?? 30}
            difficulty={generatingMeta?.difficulty ?? 'medium'}
            docTitle={generatingMeta?.docTitle ?? ''}
          />
        )}

        {activeView === 'quiz' && activeQuiz && (
          <QuizRunner
            quiz={activeQuiz}
            answers={answers}
            onAnswerChange={handleAnswerChange}
            onSubmit={handleSubmitQuiz}
            onExit={() => {
              setActiveQuiz(null);
              setActiveView('library');
            }}
          />
        )}

        {activeView === 'results' && activeQuiz && scoredResult && (
          <ResultsView
            quiz={activeQuiz}
            scored={scoredResult}
            onBackToLibrary={() => {
              setActiveQuiz(null);
              setActiveView('library');
            }}
            onRetryQuiz={() => {
              setConfigOpen(true);
            }}
          />
        )}

        {activeView === 'history' && (
          <HistoryView history={history} documents={documents} />
        )}
      </main>

      <QuizConfigModal
        open={configOpen}
        selectedDocuments={configDocuments}
        onClose={() => setConfigOpen(false)}
        onGenerate={handleGenerateQuiz}
        generating={generatingQuiz}
      />
    </div>
  );
}
