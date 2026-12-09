import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import ResultsView from "./ResultsView";
import type { AnalysisResult } from "./types";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 10;

const presets = [
  {
    id: "personal",
    number: "01",
    title: "Personal credit",
    category: "Consumer lending",
    instruction:
      "Review these documents for a personal credit application. Compare the applicant's identity, date of birth, address, income, employment, liabilities, and requested loan details. Flag conflicting information, missing KYC evidence, and any material underwriting risks. Cite the source document and location for each finding.",
  },
  {
    id: "sme",
    number: "02",
    title: "SME working capital",
    category: "Business banking",
    instruction:
      "Review these documents for an SME working-capital facility. Compare the legal entity name, ownership, registration details, revenue, cash flow, existing obligations, requested facility, and repayment capacity. Flag inconsistent figures, missing KYC or business evidence, and material credit risks. Cite the source document and location for each finding.",
  },
  {
    id: "property",
    number: "03",
    title: "Commercial property",
    category: "Real estate finance",
    instruction:
      "Review these documents for a commercial property loan. Compare borrower and guarantor details, property address, valuation, occupancy, rental income, existing debt, requested financing, and repayment coverage. Flag inconsistencies, missing KYC or property evidence, and material underwriting risks. Cite the source document and location for each finding.",
  },
] as const;

type PresetId = (typeof presets)[number]["id"] | "custom";

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isSupportedFile(file: File): boolean {
  return /\.(pdf|csv|txt)$/i.test(file.name);
}

function getFileKey(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function toMarkdown(result: AnalysisResult): string {
  const sections = [
    `# Underwriting analysis\n\n${result.consolidatedSummary}`,
    `## Documents\n${result.documents.map((document) => `- ${document.filename}${document.truncated ? " (truncated)" : ""}`).join("\n")}`,
    `## Discrepancies\n${result.discrepancies.length ? result.discrepancies.map((item) => `- **${item.severity.toUpperCase()}** ${item.description}${item.sources.map((source) => ` (${source.filename}, ${source.location})`).join("")}`).join("\n") : "No discrepancies identified."}`,
    `## Comparison table\n${result.comparisonTable.length ? result.comparisonTable.map((row) => `- **${row.field}:** ${Object.entries(row.values).map(([documentId, value]) => `${result.documents.find((document) => document.documentId === documentId)?.filename ?? documentId}: ${value ?? "—"}`).join("; ")}`).join("\n") : "No comparison rows."}`,
    `## Missing information\n${result.missingInformation.length ? result.missingInformation.map((item) => `- **${item.field}:** ${item.description}`).join("\n") : "No missing information identified."}`,
    `## Extracted facts\n${result.facts.length ? result.facts.map((fact) => `- **${fact.claim}:** ${fact.value}${fact.sources.map((source) => ` (${source.filename}, ${source.location})`).join("")}`).join("\n") : "No facts extracted."}`,
  ];
  return sections.join("\n\n");
}

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    return `Request failed with status ${response.status}.`;
  }
  return `Request failed with status ${response.status}.`;
}

function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<PresetId>("personal");
  const [instruction, setInstruction] = useState<string>(presets[0].instruction);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const addFiles = (selectedFiles: FileList | File[]) => {
    setError("");
    setNotice("");
    const incoming = Array.from(selectedFiles);
    const invalid = incoming.filter((file) => !isSupportedFile(file));
    const oversized = incoming.filter((file) => file.size > MAX_FILE_SIZE_BYTES);
    const valid = incoming.filter(
      (file) => isSupportedFile(file) && file.size <= MAX_FILE_SIZE_BYTES,
    );
    const existingKeys = new Set(files.map(getFileKey));
    const uniqueIncoming = valid.filter((file) => !existingKeys.has(getFileKey(file)));
    const exceedsLimit = files.length + uniqueIncoming.length > MAX_FILES;

    setFiles((current) => {
      const unique = [...current];
      for (const file of valid) {
        if (!unique.some((existing) => getFileKey(existing) === getFileKey(file))) {
          unique.push(file);
        }
      }
      return unique.slice(0, MAX_FILES);
    });

    if (invalid.length || oversized.length || exceedsLimit) {
      const problems = [
        invalid.length ? "Use PDF, CSV, or TXT files only." : "",
        oversized.length ? "Each file must be 5 MB or smaller." : "",
        exceedsLimit ? `You can upload up to ${MAX_FILES} documents per analysis.` : "",
      ].filter(Boolean);
      setError(problems.join(" "));
    }
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.currentTarget.files) {
      addFiles(event.currentTarget.files);
      event.currentTarget.value = "";
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length) {
      addFiles(event.dataTransfer.files);
    }
  };

  const removeFile = (fileToRemove: File) => {
    setFiles((current) =>
      current.filter((file) => getFileKey(file) !== getFileKey(fileToRemove)),
    );
    setError("");
  };

  const applyPreset = (presetId: PresetId) => {
    setSelectedPreset(presetId);
    if (presetId !== "custom") {
      const preset = presets.find((item) => item.id === presetId);
      if (preset) {
        setInstruction(preset.instruction);
      }
    }
  };

  const submitAnalysis = async () => {
    if (!files.length || !instruction.trim() || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setError("");
    setNotice("");
    setResult(null);

    const formData = new FormData();
    formData.append("instruction", instruction.trim());
    for (const file of files) {
      formData.append("documents", file);
    }

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        throw new Error(await readError(response));
      }
      const analysis = (await response.json()) as AnalysisResult;
      setResult(analysis);
      setNotice("Analysis complete. Review evidence and interpretation below.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to complete analysis. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyResult = async (format: "markdown" | "json") => {
    if (!result) {
      return;
    }
    const content =
      format === "json" ? JSON.stringify(result, null, 2) : toMarkdown(result);
    try {
      await navigator.clipboard.writeText(content);
      setNotice(`${format === "json" ? "JSON" : "Markdown"} copied to clipboard.`);
      setError("");
    } catch {
      setError("Clipboard access is unavailable in this browser.");
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Ledgerline home">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-name">ledgerline</span>
          <span className="brand-divider" />
          <span className="brand-context">Credit workspace</span>
        </a>
        <div className="topbar-right">
          <span className="secure-indicator">
            <span className="status-dot" />
            Private workspace
          </span>
          <span className="avatar" aria-label="Underwriting team">
            UW
          </span>
        </div>
      </header>

      <main className="workspace">
        <div className="eyebrow"><span>DOCUMENT INTELLIGENCE</span><i /></div>
        <div className="page-heading">
          <div>
            <h1>Underwriting review</h1>
            <p className="page-subtitle">
              Turn application documents into a traceable credit review.
            </p>
          </div>
          <div className="review-meta">
            <span className="meta-label">WORKFLOW</span>
            <span className="meta-value"><span className="status-dot" /> Two-stage review</span>
          </div>
        </div>

        <div className="workspace-grid">
          <section className="intake-column" aria-label="Analysis setup">
            <section className="panel presets-panel">
              <div className="panel-heading">
                <div className="section-index">01</div>
                <div>
                  <h2>Choose a review lens</h2>
                  <p>Start with a banking underwriting preset.</p>
                </div>
              </div>
              <div className="preset-list">
                {presets.map((preset) => (
                  <button
                    className={`preset-card ${selectedPreset === preset.id ? "is-selected" : ""}`}
                    key={preset.id}
                    onClick={() => applyPreset(preset.id)}
                    type="button"
                    aria-pressed={selectedPreset === preset.id}
                  >
                    <span className="preset-number">{preset.number}</span>
                    <span className="preset-copy">
                      <strong>{preset.title}</strong>
                      <span>{preset.category}</span>
                    </span>
                    <span className="preset-check" aria-hidden="true">
                      {selectedPreset === preset.id ? "✓" : ""}
                    </span>
                  </button>
                ))}
              </div>
              <label className="field-label" htmlFor="instruction">
                REVIEW INSTRUCTION
                <span>Customize the analysis focus</span>
              </label>
              <textarea
                id="instruction"
                className="instruction-input"
                value={instruction}
                onChange={(event) => {
                  setInstruction(event.currentTarget.value);
                  setSelectedPreset("custom");
                }}
                rows={5}
                placeholder="Tell the reviewer what to compare and flag..."
              />
            </section>

            <section className="panel upload-panel">
              <div className="panel-heading">
                <div className="section-index">02</div>
                <div>
                  <h2>Add source documents</h2>
                  <p>Documents are extracted independently before comparison.</p>
                </div>
              </div>
              <input
                ref={inputRef}
                aria-label="Choose documents"
                className="visually-hidden"
                type="file"
                accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain"
                multiple
                onChange={handleFileInput}
              />
              <div
                className={`dropzone ${isDragging ? "is-dragging" : ""}`}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={(event) => {
                  if (event.currentTarget === event.target) {
                    setIsDragging(false);
                  }
                }}
                onDrop={handleDrop}
              >
                <span className="upload-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v4a1 1 0 001 1h14a1 1 0 001-1v-4" />
                  </svg>
                </span>
                <strong>Drop files to add them</strong>
                <span className="dropzone-caption">or select from your device</span>
                <button
                  type="button"
                  className="button button-secondary browse-button"
                  onClick={() => inputRef.current?.click()}
                >
                  Browse files
                </button>
                <span className="file-rules">PDF, CSV, TXT <b>·</b> up to 5 MB each <b>·</b> 10 files max</span>
              </div>

              {files.length > 0 && (
                <div className="file-list" aria-label="Selected documents">
                  <div className="file-list-heading">
                    <span>SELECTED DOCUMENTS</span>
                    <span>{files.length} / {MAX_FILES}</span>
                  </div>
                  {files.map((file) => (
                    <div className="file-row" key={getFileKey(file)}>
                      <span className={`file-type type-${file.name.split(".").pop()?.toLowerCase()}`}>
                        {file.name.split(".").pop()?.toUpperCase()}
                      </span>
                      <span className="file-detail">
                        <strong title={file.name}>{file.name}</strong>
                        <span>{formatBytes(file.size)}</span>
                      </span>
                      <button
                        className="remove-file"
                        type="button"
                        onClick={() => removeFile(file)}
                        aria-label={`Remove ${file.name}`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="submit-area">
              {error && <div className="alert alert-error" role="alert">{error}</div>}
              {notice && !error && <div className="alert alert-success" role="status">{notice}</div>}
              <button
                className="button button-primary submit-button"
                type="button"
                onClick={submitAnalysis}
                disabled={!files.length || !instruction.trim() || isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <span className="spinner" />
                    Analyzing documents…
                  </>
                ) : (
                  <>
                    Run underwriting review
                    <span aria-hidden="true">→</span>
                  </>
                )}
              </button>
              <div className="privacy-note">
                <span aria-hidden="true">⌑</span>
                Source documents are processed securely and cited in results.
              </div>
            </div>
          </section>

          <section className="results-column" aria-label="Analysis results">
            {isSubmitting ? (
              <div className="panel processing-panel">
                <div className="processing-orbit"><span /><i /><b /></div>
                <span className="processing-label">REVIEW IN PROGRESS</span>
                <h2>Building your evidence trail</h2>
                <p>Each document is read on its own before the fact sheets are compared.</p>
                <div className="processing-stages">
                  <div className="processing-stage is-active">
                    <span className="stage-step">01</span>
                    <span><strong>Extract facts</strong><small>Reading document sources independently</small></span>
                    <span className="stage-pulse" />
                  </div>
                  <div className="processing-stage">
                    <span className="stage-step">02</span>
                    <span><strong>Interpret together</strong><small>Comparing fact sheets to your instruction</small></span>
                    <span className="stage-pending" />
                  </div>
                </div>
              </div>
            ) : result ? (
              <ResultsView result={result} onCopy={copyResult} />
            ) : (
              <div className="panel results-empty">
                <div className="empty-art" aria-hidden="true">
                  <div className="art-sheet art-sheet-back" />
                  <div className="art-sheet art-sheet-front">
                    <span /><span /><span /><span />
                  </div>
                  <div className="art-check">✓</div>
                </div>
                <span className="empty-kicker">READY WHEN YOU ARE</span>
                <h2>A clearer view of every application</h2>
                <p>
                  Add source documents to extract evidence, compare details, and surface
                  missing information—with citations back to the original files.
                </p>
                <div className="empty-footer">
                  <span><i className="mini-dot dot-fact" /> Stage 1 · Evidence extraction</span>
                  <span><i className="mini-dot dot-ai" /> Stage 2 · AI interpretation</span>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
      <footer className="app-footer">
        <span>LEDGERLINE <i /> UNDERWRITING INTELLIGENCE</span>
        <span>Decision support only · Verify material findings against source records</span>
      </footer>
    </div>
  );
}

export default App;
