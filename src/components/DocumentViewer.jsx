import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eraser,
  Highlighter,
  MousePointer,
  PenTool,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getFile } from '../db/files.js';
import { loadPdfjs } from '../parsers/pdf.js';

export const ANNOTATION_STORAGE_PREFIX = 'studyhelper:annotations:';

const COLOR_SWATCHES = [
  { id: 'yellow', label: 'Yellow', hex: '#facc15' },
  { id: 'emerald', label: 'Emerald', hex: '#4ade80' },
  { id: 'sky', label: 'Sky Blue', hex: '#38bdf8' },
  { id: 'rose', label: 'Rose', hex: '#fb7185' },
  { id: 'ink', label: 'Dark Ink', hex: '#1e293b' },
];

const LINES_PER_TEXT_PAGE = 14;

/**
 * Convert any uploaded document (.pdf, .pptx, .docx, .txt) into one unified
 * standardized study sheet list.
 *
 * @param {object} document
 * @param {number} pdfPageCount
 * @returns {Array<{ pageNumber: number, title: string, lines: string[], images: Blob[], isPdfCanvas: boolean }>}
 */
export function buildUnifiedStudyPages(document, pdfPageCount = 0) {
  if (!document) return [];
  const docTitle = document.title || 'Study Material';

  if (document.fileType === 'pdf' && pdfPageCount > 0) {
    return Array.from({ length: pdfPageCount }, (_, idx) => ({
      pageNumber: idx + 1,
      title: `${docTitle} — Page ${idx + 1}`,
      lines: [],
      blocks: [],
      images: [],
      isPdfCanvas: true,
    }));
  }

  if (Array.isArray(document.slides) && document.slides.length > 0) {
    return document.slides.map((slide, idx) => {
      const rawText = typeof slide.text === 'string' ? slide.text : slide.content || '';
      const lines = Array.isArray(slide.lines)
        ? slide.lines.filter(Boolean)
        : rawText.split(/\r?\n/u).map((l) => l.trim()).filter(Boolean);
      const blocks = Array.isArray(slide.blocks) ? slide.blocks : [];
      return {
        pageNumber: idx + 1,
        title: slide.title || `${docTitle} — Section ${idx + 1}`,
        lines,
        blocks,
        images: Array.isArray(slide.images) ? slide.images : [],
        isPdfCanvas: false,
      };
    });
  }

  const allLines = String(document.parsedText || '')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);

  if (allLines.length === 0) {
    return [
      {
        pageNumber: 1,
        title: docTitle,
        lines: ['No readable text available.'],
        blocks: [],
        images: [],
        isPdfCanvas: false,
      },
    ];
  }

  const pages = [];
  for (let i = 0; i < allLines.length; i += LINES_PER_TEXT_PAGE) {
    const chunk = allLines.slice(i, i + LINES_PER_TEXT_PAGE);
    pages.push({
      pageNumber: pages.length + 1,
      title: pages.length === 0 ? docTitle : `${docTitle} — Part ${pages.length + 1}`,
      lines: chunk,
      blocks: [],
      images: [],
      isPdfCanvas: false,
    });
  }
  return pages;
}

/**
 * Detect compact phone viewport (< 768px) while defaulting to desktop on jsdom (1024px) / SSR.
 *
 * @returns {boolean}
 */
function detectCompactViewport() {
  if (typeof window === 'undefined') return false;
  if (typeof window.innerWidth === 'number' && window.innerWidth > 0) {
    return window.innerWidth < 768;
  }
  return Boolean(window.matchMedia?.('(max-width: 767px)').matches);
}

/**
 * Render structured Word/slide blocks with headings, bullet lists, and scrollable HTML tables.
 *
 * @param {Array<{ kind: string, text: string, cells?: string[] }>} blocks
 */
function renderStructuredBlocks(blocks) {
  const nodes = [];
  let i = 0;

  while (i < blocks.length) {
    const block = blocks[i];

    if (block.kind === 'table_row') {
      const tableRows = [];
      const startIdx = i;
      while (i < blocks.length && blocks[i].kind === 'table_row') {
        const cells = Array.isArray(blocks[i].cells) && blocks[i].cells.length > 0
          ? blocks[i].cells
          : String(blocks[i].text || '').split(' | ');
        tableRows.push(cells);
        i += 1;
      }

      const hasHeader = tableRows.length > 1;
      const headerRow = hasHeader ? tableRows[0] : null;
      const bodyRows = hasHeader ? tableRows.slice(1) : tableRows;

      nodes.push(
        <div key={`table-${startIdx}`} className="study-table-wrap">
          <table className="study-table">
            {headerRow && (
              <thead>
                <tr>
                  {headerRow.map((cell, cIdx) => (
                    <th key={cIdx}>{cell}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (block.kind === 'heading') {
      nodes.push(
        <h4
          key={`heading-${i}`}
          style={{
            margin: '0.4rem 0 0.1rem',
            fontWeight: 700,
            fontSize: '1.05em',
            lineHeight: 1.35,
            color: 'var(--text-primary)',
          }}
        >
          {block.text}
        </h4>,
      );
    } else if (block.kind === 'list') {
      nodes.push(
        <p
          key={`list-${i}`}
          style={{
            margin: 0,
            paddingLeft: '1rem',
            color: 'var(--text-primary)',
          }}
        >
          {block.text}
        </p>,
      );
    } else {
      nodes.push(
        <p key={`para-${i}`} style={{ margin: 0, color: 'var(--text-primary)' }}>
          {block.text}
        </p>,
      );
    }

    i += 1;
  }

  return nodes;
}

/**
 * Safely load saved stroke annotations from localStorage.
 *
 * @param {string} docId
 * @returns {Record<number, Array<{ tool: string, color: string, lineWidth: number, opacity: number, points: Array<{ x: number, y: number }> }>>}
 */
function loadSavedAnnotations(docId) {
  try {
    const raw = window.localStorage.getItem(`${ANNOTATION_STORAGE_PREFIX}${docId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Render one standardized Study Sheet Card with PDF/text content and
 * a normalized HTML5 annotation canvas overlay.
 */
function StudySheetCard({
  page,
  totalPages,
  zoom,
  isCompactViewport,
  pdfDoc,
  tool,
  color,
  strokes,
  onAddStroke,
  onEraseAt,
}) {
  const pdfCanvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const cardRef = useRef(null);
  const activeStrokeRef = useRef(null);
  const renderedPdfRef = useRef(null);
  const [imageUrls, setImageUrls] = useState([]);
  const [cardSize, setCardSize] = useState({ width: 860, height: 600 });
  const [isVisible, setIsVisible] = useState(
    () => !page.isPdfCanvas || typeof IntersectionObserver === 'undefined',
  );

  // Lazy-track viewport visibility so large PDFs only render canvases near the viewport
  useEffect(() => {
    if (!page.isPdfCanvas) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return undefined;
    }
    const el = cardRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: '400px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [page.isPdfCanvas]);

  // Manage Object URLs for embedded slide/docx images
  useEffect(() => {
    if (!page.images || page.images.length === 0 || typeof URL?.createObjectURL !== 'function') {
      setImageUrls([]);
      return undefined;
    }
    const urls = page.images
      .filter((img) => img instanceof Blob)
      .map((blob) => URL.createObjectURL(blob));
    setImageUrls(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [page.images]);

  // Render PDF page canvas only when visible near the viewport
  useEffect(() => {
    if (!isVisible || !page.isPdfCanvas || !pdfDoc || !pdfCanvasRef.current) return undefined;
    const prev = renderedPdfRef.current;
    if (prev && prev.pdfDoc === pdfDoc && prev.pageNumber === page.pageNumber && prev.zoom === zoom) {
      return undefined;
    }
    let cancelled = false;
    let renderTask = null;

    (async () => {
      try {
        const pdfPage = await pdfDoc.getPage(page.pageNumber);
        if (cancelled) return;
        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const targetWidth = Math.max(320, 800 * zoom);
        const scale = targetWidth / Math.max(1, baseViewport.width);
        const viewport = pdfPage.getViewport({ scale });
        const canvas = pdfCanvasRef.current;
        if (!canvas) return;
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        renderTask = pdfPage.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (!cancelled) {
          renderedPdfRef.current = { pdfDoc, pageNumber: page.pageNumber, zoom };
        }
      } catch {
        // Ignore cancelled or headless render errors
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {
        // Ignore cancellation errors
      }
    };
  }, [isVisible, page.isPdfCanvas, page.pageNumber, pdfDoc, zoom]);

  // Keep overlay canvas dimensions synced to card size
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return undefined;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCardSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    syncSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(syncSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    return undefined;
  }, [zoom, page.lines.length, page.blocks?.length, imageUrls.length]);

  const drawStrokes = useCallback(
    (strokeList, liveStroke = null) => {
      const canvas = overlayCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext?.('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const all = liveStroke ? [...strokeList, liveStroke] : strokeList;

      for (const stroke of all) {
        if (!stroke.points || stroke.points.length === 0) continue;
        ctx.save();
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.lineWidth * zoom;
        ctx.globalAlpha = stroke.opacity;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        const first = stroke.points[0];
        ctx.moveTo(first.x * canvas.width, first.y * canvas.height);
        if (stroke.points.length === 1) {
          ctx.lineTo(first.x * canvas.width + 0.1, first.y * canvas.height + 0.1);
        } else {
          for (let i = 1; i < stroke.points.length; i += 1) {
            ctx.lineTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    },
    [zoom],
  );

  useEffect(() => {
    drawStrokes(strokes);
  }, [strokes, cardSize, drawStrokes]);

  const toNormalizedPoint = (event) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 1;
    const height = rect.height || 1;
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / height)),
    };
  };

  const handlePointerDown = (event) => {
    if (tool === 'read') return;
    event.preventDefault();
    const pt = toNormalizedPoint(event);
    if (tool === 'eraser') {
      onEraseAt(page.pageNumber, pt);
      activeStrokeRef.current = { tool: 'eraser' };
      return;
    }
    const isHighlighter = tool === 'highlighter';
    const nextStroke = {
      tool,
      color,
      lineWidth: isHighlighter ? 20 : 3,
      opacity: isHighlighter ? 0.35 : 1.0,
      points: [pt],
    };
    activeStrokeRef.current = nextStroke;
    drawStrokes(strokes, nextStroke);
  };

  const handlePointerMove = (event) => {
    const active = activeStrokeRef.current;
    if (!active) return;
    const pt = toNormalizedPoint(event);
    if (active.tool === 'eraser') {
      onEraseAt(page.pageNumber, pt);
      return;
    }
    active.points.push(pt);
    drawStrokes(strokes, active);
  };

  const handlePointerUp = () => {
    const active = activeStrokeRef.current;
    if (!active) return;
    activeStrokeRef.current = null;
    if (active.tool !== 'eraser' && active.points?.length > 0) {
      onAddStroke(page.pageNumber, active);
    }
  };

  const sheetWidth = Math.round(860 * zoom);

  return (
    <article
      ref={cardRef}
      className="neu-card"
      data-testid={`study-page-${page.pageNumber}`}
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: sheetWidth,
        margin: '0 auto',
        padding: isCompactViewport ? '0.9rem 1rem' : '1.5rem 2rem',
        display: 'flex',
        flexDirection: 'column',
        gap: isCompactViewport ? '0.75rem' : '1rem',
        overflow: 'hidden',
      }}
    >
      {/* Unified Sheet Header */}
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          paddingBottom: '0.65rem',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <h3
          style={{
            fontSize: isCompactViewport
              ? `calc(clamp(0.98rem, 3.2vw, 1.12rem) * ${zoom})`
              : `${Math.max(0.95, 1.05 * zoom)}rem`,
            fontWeight: 700,
            lineHeight: 1.3,
          }}
        >
          {page.title}
        </h3>
        <span className="neu-badge neu-badge-blue" style={{ flexShrink: 0 }}>
          Study Page {page.pageNumber} of {totalPages}
        </span>
      </header>

      {/* Standardized Sheet Body */}
      {page.isPdfCanvas ? (
        <div style={{ display: 'flex', justifyContent: 'center', overflowX: 'auto' }}>
          <canvas
            ref={pdfCanvasRef}
            style={{ maxWidth: '100%', height: 'auto', borderRadius: 10 }}
          />
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
            fontSize: isCompactViewport
              ? `calc(clamp(0.92rem, 2.6vw, 1.05rem) * ${zoom})`
              : `${Math.max(0.88, 0.98 * zoom)}rem`,
            lineHeight: 1.65,
            maxWidth: '72ch',
            width: '100%',
            userSelect: tool === 'read' ? 'text' : 'none',
            WebkitUserSelect: tool === 'read' ? 'text' : 'none',
          }}
        >
          {Array.isArray(page.blocks) && page.blocks.length > 0
            ? renderStructuredBlocks(page.blocks)
            : page.lines.map((line, idx) => {
                const isBullet = /^[•▪◦■✓➢❑\-*]\s+/u.test(line);
                return (
                  <p
                    key={idx}
                    style={{
                      margin: 0,
                      paddingLeft: isBullet ? '1rem' : 0,
                      color: 'var(--text-primary)',
                    }}
                  >
                    {line}
                  </p>
                );
              })}

          {imageUrls.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              {imageUrls.map((url, idx) => (
                <img
                  key={url}
                  src={url}
                  alt={`Study figure ${idx + 1}`}
                  style={{ maxWidth: '100%', height: 'auto', maxHeight: 360, borderRadius: 12, objectFit: 'contain' }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Unified Sheet Footer */}
      <footer
        style={{
          paddingTop: '0.6rem',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.78rem',
          color: 'var(--text-secondary)',
        }}
      >
        <span>Unified Study Sheet</span>
        <span>
          {strokes.length > 0 ? `${strokes.length} annotation${strokes.length === 1 ? '' : 's'}` : 'Ready for review'}
        </span>
      </footer>

      {/* Review-Only Normalized Annotation Canvas Overlay */}
      <canvas
        ref={overlayCanvasRef}
        className="study-annotation-canvas"
        data-testid={`study-annotation-canvas-${page.pageNumber}`}
        width={cardSize.width}
        height={cardSize.height}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: tool === 'read' ? 'none' : 'auto',
          cursor:
            tool === 'pen' || tool === 'highlighter'
              ? 'crosshair'
              : tool === 'eraser'
                ? 'cell'
                : 'default',
          touchAction: tool === 'read' ? 'pan-y pinch-zoom' : 'none',
        }}
      />
    </article>
  );
}

/**
 * Unified In-App Study Material Viewer with Review-Only Pen & Highlighter Canvas Toolkit.
 *
 * @param {{
 *   document: object,
 *   onBackToLibrary: () => void,
 *   onStartQuiz: (docId: string) => void
 * }} props
 */
export function DocumentViewer({ document, onBackToLibrary, onStartQuiz }) {
  const [tool, setTool] = useState('read');
  const [color, setColor] = useState(COLOR_SWATCHES[0].hex);
  const [zoom, setZoom] = useState(1);
  const [isCompactViewport, setIsCompactViewport] = useState(() => detectCompactViewport());
  const [toolsOpen, setToolsOpen] = useState(() => !detectCompactViewport());
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [annotationsState, setAnnotationsState] = useState(() => ({
    docId: document?.id,
    pages: loadSavedAnnotations(document?.id),
  }));
  const [lastAnnotatedPage, setLastAnnotatedPage] = useState(1);
  const annotationsByPage =
    annotationsState.docId === document?.id ? annotationsState.pages : {};

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncViewport = () => {
      const compact = detectCompactViewport();
      setIsCompactViewport((prev) => {
        if (prev !== compact) {
          setToolsOpen(!compact);
        }
        return compact;
      });
    };
    window.addEventListener('resize', syncViewport);
    const mq = window.matchMedia?.('(max-width: 767px)');
    mq?.addEventListener?.('change', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      mq?.removeEventListener?.('change', syncViewport);
    };
  }, []);

  useEffect(() => {
    setAnnotationsState({
      docId: document?.id,
      pages: loadSavedAnnotations(document?.id),
    });
  }, [document?.id]);

  // Persist offline annotations in localStorage only when state belongs to current doc
  useEffect(() => {
    if (!document?.id || annotationsState.docId !== document.id) return;
    try {
      window.localStorage.setItem(
        `${ANNOTATION_STORAGE_PREFIX}${document.id}`,
        JSON.stringify(annotationsState.pages),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [document?.id, annotationsState]);

  // Load PDF binary from IndexedDB when available in browser/Electron
  useEffect(() => {
    setPdfDoc(null);
    setPdfPageCount(0);
    if (!document?.id || document.fileType !== 'pdf' || typeof DOMMatrix === 'undefined') {
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        const record = await getFile(document.id);
        if (cancelled || !record?.blob) return;
        const pdfjs = await loadPdfjs();
        const data = new Uint8Array(await record.blob.arrayBuffer());
        const loaded = await pdfjs.getDocument({
          data,
          useWorkerFetch: false,
          isEvalSupported: false,
          disableFontFace: true,
          verbosity: 0,
        }).promise;
        if (!cancelled) {
          setPdfDoc(loaded);
          setPdfPageCount(loaded.numPages || 0);
        }
      } catch {
        // Fall back seamlessly to unified text study sheets
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [document?.id, document?.fileType]);

  const pages = useMemo(
    () => buildUnifiedStudyPages(document, pdfPageCount),
    [document, pdfPageCount],
  );

  const handleAddStroke = useCallback(
    (pageNumber, stroke) => {
      setLastAnnotatedPage(pageNumber);
      setAnnotationsState((prev) => ({
        docId: document?.id,
        pages: {
          ...(prev.docId === document?.id ? prev.pages : {}),
          [pageNumber]: [
            ...((prev.docId === document?.id ? prev.pages[pageNumber] : null) || []),
            stroke,
          ],
        },
      }));
    },
    [document?.id],
  );

  const handleEraseAt = useCallback(
    (pageNumber, point) => {
      const hitRadius = 0.035;
      const distanceToSegment = (p, a, b) => {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
        return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
      };
      const strokeHitsPoint = (stroke) => {
        const pts = stroke.points;
        if (!pts || pts.length === 0) return false;
        if (pts.length === 1) return Math.hypot(pts[0].x - point.x, pts[0].y - point.y) <= hitRadius;
        for (let i = 1; i < pts.length; i += 1) {
          if (distanceToSegment(point, pts[i - 1], pts[i]) <= hitRadius) return true;
        }
        return false;
      };
      setAnnotationsState((prev) => {
        if (prev.docId !== document?.id) return prev;
        const existing = prev.pages[pageNumber];
        if (!existing || existing.length === 0) return prev;
        const filtered = existing.filter((stroke) => !strokeHitsPoint(stroke));
        if (filtered.length === existing.length) return prev;
        return {
          docId: prev.docId,
          pages: { ...prev.pages, [pageNumber]: filtered },
        };
      });
    },
    [document?.id],
  );

  const handleUndo = () => {
    setAnnotationsState((prev) => {
      if (prev.docId !== document?.id) return prev;
      const targetPage =
        (prev.pages[lastAnnotatedPage]?.length || 0) > 0
          ? lastAnnotatedPage
          : Object.keys(prev.pages)
              .map(Number)
              .reverse()
              .find((p) => (prev.pages[p]?.length || 0) > 0);
      if (!targetPage) return prev;
      const list = prev.pages[targetPage] || [];
      return {
        docId: prev.docId,
        pages: { ...prev.pages, [targetPage]: list.slice(0, -1) },
      };
    });
  };

  const handleClearAnnotations = () => {
    setAnnotationsState({ docId: document?.id, pages: {} });
  };

  const totalStrokes = Object.values(annotationsByPage).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0,
  );

  const fileTypeLabel = String(document?.fileType || 'doc').toUpperCase();
  const hasActiveAnnotationTool = tool !== 'read';

  const annotationControls = (
    <>
      {/* Pen & Highlighter Mode Tools */}
      <div style={{ display: 'flex', alignItems: 'center', gap: isCompactViewport ? '0.35rem' : '0.45rem', flexWrap: isCompactViewport ? 'nowrap' : 'wrap' }}>
        {[
          { id: 'read', label: 'Read / Scroll', icon: MousePointer },
          { id: 'pen', label: 'Pen', icon: PenTool },
          { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
          { id: 'eraser', label: 'Eraser', icon: Eraser },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`neu-btn ${tool === id ? 'active' : ''}`}
            aria-pressed={tool === id}
            style={{
              padding: isCompactViewport ? '0.35rem 0.6rem' : '0.45rem 0.75rem',
              fontSize: isCompactViewport ? '0.78rem' : '0.82rem',
              minHeight: isCompactViewport ? 36 : undefined,
              whiteSpace: 'nowrap',
              border: tool === id ? '2px solid var(--accent-blue)' : undefined,
            }}
            onClick={() => setTool(id)}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {/* Color Swatches */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }} aria-label="Annotation colors">
        {COLOR_SWATCHES.map((swatch) => (
          <button
            key={swatch.id}
            type="button"
            aria-label={`Color ${swatch.label}`}
            aria-pressed={color === swatch.hex}
            title={swatch.label}
            onClick={() => setColor(swatch.hex)}
            style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: swatch.hex,
              border: color === swatch.hex ? '3px solid var(--accent-blue)' : '2px solid var(--border-subtle)',
              cursor: 'pointer',
              padding: 0,
              flexShrink: 0,
            }}
          />
        ))}
      </div>

      {/* Undo, Clear, Zoom */}
      <div style={{ display: 'flex', alignItems: 'center', gap: isCompactViewport ? '0.35rem' : '0.45rem', flexWrap: isCompactViewport ? 'nowrap' : 'wrap' }}>
        <button
          type="button"
          className="neu-btn"
          style={{
            padding: isCompactViewport ? '0.35rem 0.6rem' : '0.45rem 0.7rem',
            fontSize: isCompactViewport ? '0.78rem' : '0.82rem',
            minHeight: isCompactViewport ? 36 : undefined,
            whiteSpace: 'nowrap',
          }}
          disabled={totalStrokes === 0}
          onClick={handleUndo}
          aria-label="Undo annotation"
        >
          <Undo2 size={15} />
          Undo
        </button>

        <button
          type="button"
          className="neu-btn neu-btn-danger"
          style={{
            padding: isCompactViewport ? '0.35rem 0.6rem' : '0.45rem 0.7rem',
            fontSize: isCompactViewport ? '0.78rem' : '0.82rem',
            minHeight: isCompactViewport ? 36 : undefined,
            whiteSpace: 'nowrap',
          }}
          disabled={totalStrokes === 0}
          onClick={handleClearAnnotations}
        >
          <RotateCcw size={15} />
          Clear Annotations
        </button>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
          <button
            type="button"
            className="neu-btn neu-btn-icon"
            style={{ width: 32, height: 32, minHeight: 32 }}
            disabled={zoom <= 0.5}
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            aria-label="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, minWidth: 42, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="neu-btn neu-btn-icon"
            style={{ width: 32, height: 32, minHeight: 32 }}
            disabled={zoom >= 2}
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
            aria-label="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
        </div>

        {!isCompactViewport && (
          <button
            type="button"
            className="neu-btn neu-btn-primary"
            style={{ padding: '0.48rem 0.9rem', fontSize: '0.84rem' }}
            onClick={() => onStartQuiz(document.id)}
          >
            <Play size={15} />
            Start Quiz
          </button>
        )}
      </div>
    </>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isCompactViewport ? '0.85rem' : '1.25rem', maxWidth: 1120, width: '100%', margin: '0 auto' }}>
      {/* Sticky Review-Only Annotation & Study Toolbar */}
      <div
        className="neu-card"
        role="toolbar"
        aria-label="Study Material Review Toolbar"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 20,
          padding: isCompactViewport ? '0.45rem 0.65rem' : '0.85rem 1.15rem',
          display: 'flex',
          flexDirection: isCompactViewport ? 'column' : 'row',
          flexWrap: isCompactViewport ? 'nowrap' : 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: isCompactViewport ? (toolsOpen ? '0.5rem' : 0) : '0.75rem',
        }}
      >
        {isCompactViewport ? (
          <>
            <div
              style={{
                width: '100%',
                minHeight: 42,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.4rem',
                flexWrap: 'nowrap',
              }}
            >
              <button
                type="button"
                className="neu-btn"
                aria-label="Back to Library"
                style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', minHeight: 38 }}
                onClick={onBackToLibrary}
              >
                <ArrowLeft size={15} />
                Back
              </button>

              <span className="neu-badge neu-badge-blue" style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                {fileTypeLabel} · {pages.length}P
              </span>

              <button
                type="button"
                className={`neu-btn ${toolsOpen || hasActiveAnnotationTool ? 'active' : ''}`}
                data-testid="toggle-study-tools"
                aria-expanded={toolsOpen}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.8rem',
                  minHeight: 38,
                  position: 'relative',
                }}
                onClick={() => setToolsOpen((open) => !open)}
              >
                <SlidersHorizontal size={14} />
                Tools
                {hasActiveAnnotationTool && (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: color,
                      display: 'inline-block',
                    }}
                  />
                )}
              </button>

              <button
                type="button"
                className="neu-btn neu-btn-primary"
                aria-label="Start Quiz"
                style={{ padding: '0.35rem 0.7rem', fontSize: '0.8rem', minHeight: 38, whiteSpace: 'nowrap' }}
                onClick={() => onStartQuiz(document.id)}
              >
                <Play size={14} />
                Quiz
              </button>
            </div>

            {toolsOpen && <div className="study-tools-strip">{annotationControls}</div>}
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="neu-btn"
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem' }}
                onClick={onBackToLibrary}
              >
                <ArrowLeft size={15} />
                Back to Library
              </button>

              <span className="neu-badge neu-badge-blue">
                {fileTypeLabel} · {pages.length} {pages.length === 1 ? 'Page' : 'Pages'}
              </span>
            </div>

            {annotationControls}
          </>
        )}
      </div>

      {/* Unified Study Sheets List */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: isCompactViewport ? '0.9rem' : '1.25rem', paddingBottom: '2rem' }}>
        {pages.map((page) => (
          <StudySheetCard
            key={page.pageNumber}
            page={page}
            totalPages={pages.length}
            zoom={zoom}
            isCompactViewport={isCompactViewport}
            pdfDoc={pdfDoc}
            tool={tool}
            color={color}
            strokes={annotationsByPage[page.pageNumber] || []}
            onAddStroke={handleAddStroke}
            onEraseAt={handleEraseAt}
          />
        ))}
      </section>
    </div>
  );
}
