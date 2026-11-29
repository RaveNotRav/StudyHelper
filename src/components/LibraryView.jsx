import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CheckSquare,
  FileText,
  Play,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { formatDate, formatFileSize } from '../lib/format.js';

/**
 * Library & Upload View: handles PDF/PPTX/DOCX/TXT uploads, cascade delete,
 * in-app study review, and single or multi-lesson quiz selection.
 *
 * @param {{
 *   documents: Array<object>,
 *   selectedIds: Set<string>,
 *   onToggleSelect: (id: string) => void,
 *   onUploadFiles: (files: FileList | File[]) => Promise<void>,
 *   onDeleteDocument: (id: string) => Promise<void>,
 *   onStudyDocument: (id: string) => void,
 *   onStartSingleQuiz: (id: string) => void,
 *   onOpenSelectedQuizConfig: () => void,
 *   uploading: boolean,
 *   error: string | null
 * }} props
 */
export function LibraryView({
  documents,
  selectedIds,
  onToggleSelect,
  onUploadFiles,
  onDeleteDocument,
  onStudyDocument,
  onStartSingleQuiz,
  onOpenSelectedQuizConfig,
  uploading,
  error,
}) {
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    await onUploadFiles(fileList);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const onDrop = async (event) => {
    event.preventDefault();
    setDragActive(false);
    await handleFiles(event.dataTransfer?.files);
  };

  const badgeClass = (fileType) => {
    const ext = String(fileType || '').toLowerCase();
    if (ext === 'pdf') return 'neu-badge neu-badge-pdf';
    if (ext === 'pptx') return 'neu-badge neu-badge-pptx';
    return 'neu-badge neu-badge-blue';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 1120, width: '100%', margin: '0 auto' }}>
      <section
        className={`neu-card ${dragActive ? 'neu-inset' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        style={{
          padding: '2rem',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.85rem',
          border: dragActive ? '2px dashed var(--accent-blue)' : undefined,
        }}
      >
        <div
          className="neu-inset"
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--accent-blue)',
          }}
        >
          <UploadCloud size={26} />
        </div>
        <div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.25rem' }}>
            Upload Study Materials
          </h2>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Drag and drop PDF, PowerPoint (.pptx), Word (.docx), or Text (.txt) files here — stored 100% offline.
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.pptx,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          multiple
          data-testid="file-upload-input"
          style={{ display: 'none' }}
          onChange={(e) => handleFiles(e.target.files)}
        />
        <button
          type="button"
          className="neu-btn neu-btn-primary"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <UploadCloud size={18} />
          {uploading ? 'Processing Lesson...' : 'Choose Files'}
        </button>

        {error && (
          <div
            role="alert"
            style={{
              color: 'var(--accent-rose)',
              fontSize: '0.88rem',
              fontWeight: 600,
              marginTop: '0.25rem',
            }}
          >
            {error}
          </div>
        )}
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
            Saved Lessons ({documents.length})
          </h3>

          {selectedIds.size > 0 && (
            <button
              type="button"
              className="neu-btn neu-btn-primary"
              onClick={onOpenSelectedQuizConfig}
            >
              <Play size={16} />
              Start Quiz ({selectedIds.size} selected)
            </button>
          )}
        </div>

        {documents.length === 0 ? (
          <div className="neu-card-sm neu-inset" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            No lessons saved yet. Upload a PDF, PPTX, DOCX, or TXT file above to study or generate your first quiz.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
              gap: '1.15rem',
            }}
          >
            {documents.map((doc) => {
              const isSelected = selectedIds.has(doc.id);
              const unitCount = doc.fileType === 'pptx' ? doc.slideCount || doc.pageCount : doc.pageCount;
              const unitLabel = doc.fileType === 'pptx' ? 'slides' : 'pages';

              return (
                <article
                  key={doc.id}
                  className="neu-card neu-card-interactive"
                  style={{
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    border: isSelected ? '2px solid var(--accent-blue)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span className={badgeClass(doc.fileType)}>
                          {String(doc.fileType || 'doc').toUpperCase()}
                        </span>
                        {doc.hasMath && (
                          <span className="neu-badge neu-badge-emerald" title="Quantitative formulas detected">
                            <Calculator size={12} />
                            Math / Formulas
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        className="neu-btn"
                        style={{ padding: '0.35rem 0.55rem', fontSize: '0.78rem' }}
                        onClick={() => onToggleSelect(doc.id)}
                        aria-label={isSelected ? `Deselect ${doc.title}` : `Select ${doc.title}`}
                      >
                        {isSelected ? <CheckSquare size={15} color="var(--accent-blue)" /> : <Square size={15} />}
                        {isSelected ? 'Selected' : 'Select'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <FileText size={18} style={{ color: 'var(--accent-blue)', flexShrink: 0, marginTop: 2 }} />
                      <h4 style={{ fontSize: '1rem', fontWeight: 700, lineHeight: 1.3, wordBreak: 'break-word' }}>
                        {doc.title}
                      </h4>
                    </div>

                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                      {unitCount > 0 && <span>{unitCount} {unitLabel}</span>}
                      {doc.fileSize > 0 && <span>{formatFileSize(doc.fileSize)}</span>}
                      {doc.uploadDate && <span>{formatDate(doc.uploadDate)}</span>}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)' }}>
                    <button
                      type="button"
                      className="neu-btn"
                      style={{ flex: 1, padding: '0.55rem 0.75rem', fontSize: '0.85rem' }}
                      onClick={() => onStudyDocument(doc.id)}
                      aria-label={`Study ${doc.title}`}
                    >
                      <BookOpen size={15} />
                      Study
                    </button>
                    <button
                      type="button"
                      className="neu-btn neu-btn-primary"
                      style={{ flex: 1, padding: '0.55rem 0.75rem', fontSize: '0.85rem' }}
                      onClick={() => onStartSingleQuiz(doc.id)}
                    >
                      <Play size={15} />
                      Start Quiz
                    </button>
                    <button
                      type="button"
                      className="neu-btn neu-btn-danger"
                      style={{ padding: '0.55rem 0.7rem' }}
                      onClick={() => onDeleteDocument(doc.id)}
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
