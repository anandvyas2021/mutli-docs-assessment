import { useState } from "react";
import type {
  AnalysisResult,
  ComparisonRow,
  Discrepancy,
  MissingInformationItem,
  Source,
} from "./types";

type ResultTab =
  | "summary"
  | "discrepancies"
  | "comparison"
  | "missing"
  | "facts";

type CopyFormat = "markdown" | "json";

export interface ResultsViewProps {
  result: AnalysisResult;
  onCopy: (format: CopyFormat) => void;
}

const tabs: Array<{ id: ResultTab; label: string; stage: 1 | 2 }> = [
  { id: "summary", label: "Summary", stage: 2 },
  { id: "discrepancies", label: "Discrepancies", stage: 2 },
  { id: "comparison", label: "Comparison table", stage: 2 },
  { id: "missing", label: "Missing info", stage: 2 },
  { id: "facts", label: "Extracted facts", stage: 1 },
];

function SourceBadges({ sources }: { sources: Source[] }) {
  if (!sources.length) {
    return <span className="no-source">No direct source cited</span>;
  }

  return (
    <div className="source-list">
      {sources.map((source, index) => (
        <details
          className="source-badge"
          key={`${source.documentId}-${source.location}-${index}`}
        >
          <summary>
            <span className="source-icon" aria-hidden="true">↗</span>
            <span>{source.filename}</span>
            <b>{source.location}</b>
          </summary>
          <p>{source.excerpt}</p>
        </details>
      ))}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return <div className="tab-empty">{message}</div>;
}

function SummaryContent({ result }: { result: AnalysisResult }) {
  const highRiskCount = result.discrepancies.filter(
    (item) => item.severity === "high",
  ).length;
  const truncatedCount = result.documents.filter(
    (document) => document.truncated,
  ).length;

  return (
    <div className="summary-content">
      <div className="result-stat-grid">
        <div className="result-stat">
          <span>DOCUMENTS REVIEWED</span>
          <strong>{result.documents.length.toString().padStart(2, "0")}</strong>
        </div>
        <div className="result-stat">
          <span>FACTS EXTRACTED</span>
          <strong>{result.facts.length.toString().padStart(2, "0")}</strong>
        </div>
        <div className="result-stat">
          <span>DISCREPANCIES</span>
          <strong className={highRiskCount ? "stat-warn" : ""}>
            {result.discrepancies.length.toString().padStart(2, "0")}
          </strong>
        </div>
        <div className="result-stat">
          <span>MISSING ITEMS</span>
          <strong className={result.missingInformation.length ? "stat-warn" : ""}>
            {result.missingInformation.length.toString().padStart(2, "0")}
          </strong>
        </div>
      </div>

      <article className="interpretation-card">
        <div className="content-card-heading">
          <span className="stage-badge stage-two">STAGE 2</span>
          <span className="content-overline">AI INTERPRETATION</span>
        </div>
        <h3>Consolidated assessment</h3>
        <p className="summary-text">{result.consolidatedSummary}</p>
        {result.sources.length > 0 && (
          <div className="evidence-block">
            <span className="evidence-label">EVIDENCE REFERENCED</span>
            <SourceBadges sources={result.sources} />
          </div>
        )}
      </article>

      <div className="document-review-list">
        <div className="subsection-title">
          <h3>Document coverage</h3>
          <span>{result.documents.length} source{result.documents.length === 1 ? "" : "s"}</span>
        </div>
        {result.documents.map((document) => (
          <div className="document-review-row" key={document.documentId}>
            <span className="document-check" aria-hidden="true">✓</span>
            <span className="document-review-name">{document.filename}</span>
            {document.truncated ? (
              <span className="truncated-label">Character limit reached</span>
            ) : (
              <span className="complete-label">Processed</span>
            )}
          </div>
        ))}
        {truncatedCount > 0 && (
          <p className="truncation-note">
            {truncatedCount} document{truncatedCount === 1 ? "" : "s"} exceeded the per-document character limit; results use the extracted portion.
          </p>
        )}
      </div>
    </div>
  );
}

function DiscrepanciesContent({
  discrepancies,
}: {
  discrepancies: Discrepancy[];
}) {
  if (!discrepancies.length) {
    return <EmptyState message="No discrepancies were identified across the supplied fact sheets." />;
  }

  return (
    <div className="finding-list">
      {discrepancies.map((item, index) => (
        <article className="finding-card" key={item.id}>
          <div className="finding-topline">
            <span className={`severity-chip severity-${item.severity}`}>
              <i /> {item.severity}
            </span>
            <span className="finding-number">FINDING {String(index + 1).padStart(2, "0")}</span>
          </div>
          <p>{item.description}</p>
          <SourceBadges sources={item.sources} />
        </article>
      ))}
    </div>
  );
}

function ComparisonContent({
  comparisonTable,
  result,
}: {
  comparisonTable: ComparisonRow[];
  result: AnalysisResult;
}) {
  if (!comparisonTable.length) {
    return <EmptyState message="No comparable fields were returned for this review." />;
  }

  return (
    <div className="comparison-wrap">
      <div className="table-scroll">
        <table className="comparison-table">
          <thead>
            <tr>
              <th scope="col">FIELD</th>
              {result.documents.map((document) => (
                <th scope="col" key={document.documentId}>{document.filename}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {comparisonTable.map((row, index) => (
              <tr key={`${row.field}-${index}`}>
                <th scope="row">{row.field}</th>
                {result.documents.map((document) => {
                  const value = row.values[document.documentId];
                  return (
                    <td
                      className={value === null || value === undefined ? "value-missing" : ""}
                      key={document.documentId}
                    >
                      {value ?? "Not found"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="comparison-sources">
        <span className="evidence-label">TABLE EVIDENCE</span>
        {comparisonTable.map((row, index) => (
          <div className="comparison-source-row" key={`${row.field}-source-${index}`}>
            <span>{row.field}</span>
            <SourceBadges sources={row.sources} />
          </div>
        ))}
      </div>
    </div>
  );
}

function MissingContent({
  missingInformation,
}: {
  missingInformation: MissingInformationItem[];
}) {
  if (!missingInformation.length) {
    return <EmptyState message="No missing information was flagged by this review." />;
  }

  return (
    <div className="missing-list">
      <div className="missing-banner">
        <span className="missing-banner-icon">!</span>
        <span>
          <strong>Complete the evidence picture</strong>
          <small>Items below were not sufficiently supported by the submitted documents.</small>
        </span>
      </div>
      {missingInformation.map((item) => (
        <article className="missing-card" key={item.id}>
          <div className="missing-card-head">
            <span className="missing-indicator" />
            <h3>{item.field}</h3>
          </div>
          <p>{item.description}</p>
          {item.expectedFrom.length > 0 && (
            <div className="expected-from">
              <span>EXPECTED FROM</span>
              {item.expectedFrom.map((filename) => (
                <span className="expected-file" key={filename}>{filename}</span>
              ))}
            </div>
          )}
          <SourceBadges sources={item.sources} />
        </article>
      ))}
    </div>
  );
}

function FactsContent({ result }: { result: AnalysisResult }) {
  if (!result.facts.length) {
    return <EmptyState message="No facts were extracted from the submitted documents." />;
  }

  return (
    <div className="facts-content">
      <div className="facts-stage-note">
        <span className="stage-badge stage-one">STAGE 1</span>
        <span>
          <strong>Evidence extraction</strong>
          <small>Facts below are extracted per document before any cross-document interpretation.</small>
        </span>
      </div>
      {result.documents.map((document) => {
        const documentFacts = result.facts.filter((fact) =>
          fact.sources.some((source) => source.documentId === document.documentId),
        );
        return (
          <section className="fact-document" key={document.documentId}>
            <div className="fact-document-heading">
              <span className="document-icon" aria-hidden="true">▤</span>
              <div>
                <h3>{document.filename}</h3>
                <span>{documentFacts.length} extracted fact{documentFacts.length === 1 ? "" : "s"}</span>
              </div>
              {document.truncated && <span className="truncated-label">Truncated</span>}
            </div>
            {documentFacts.length ? (
              <div className="fact-list">
                {documentFacts.map((fact) => (
                  <article className="fact-row" key={fact.id}>
                    <span className="fact-bullet" />
                    <div className="fact-main">
                      <span className="fact-claim">{fact.claim}</span>
                      <p>{fact.value}</p>
                      <SourceBadges sources={fact.sources} />
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="no-facts">No facts extracted from this document.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function ResultsView({ result, onCopy }: ResultsViewProps) {
  const [activeTab, setActiveTab] = useState<ResultTab>("summary");
  const activeStage = tabs.find((tab) => tab.id === activeTab)?.stage ?? 2;

  return (
    <div className="results-panel">
      <div className="results-heading">
        <div>
          <div className="results-kicker"><span className="result-live-dot" /> REVIEW COMPLETE</div>
          <h2>Analysis results</h2>
          <p>Evidence extraction and AI interpretation are shown separately.</p>
        </div>
        <div className="copy-actions">
          <button type="button" className="button button-copy" onClick={() => onCopy("markdown")}>
            <span aria-hidden="true">⌘</span> Copy Markdown
          </button>
          <button type="button" className="button button-copy" onClick={() => onCopy("json")}>
            <span aria-hidden="true">{ }</span> Copy JSON
          </button>
        </div>
      </div>

      <div className="stage-legend">
        <div className={`stage-legend-item ${activeStage === 1 ? "is-current" : ""}`}>
          <span className="stage-badge stage-one">STAGE 1</span>
          <span><strong>Extracted evidence</strong><small>Per-document fact sheets</small></span>
        </div>
        <span className="stage-connector" aria-hidden="true">→</span>
        <div className={`stage-legend-item ${activeStage === 2 ? "is-current" : ""}`}>
          <span className="stage-badge stage-two">STAGE 2</span>
          <span><strong>AI interpretation</strong><small>Cross-document analysis</small></span>
        </div>
      </div>

      <div className="results-tabs" role="tablist" aria-label="Analysis result sections">
        {tabs.map((tab) => (
          <button
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`panel-${tab.id}`}
            className={`result-tab ${activeTab === tab.id ? "is-active" : ""}`}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.id === "discrepancies" && result.discrepancies.length > 0 && (
              <span className="tab-count">{result.discrepancies.length}</span>
            )}
            {tab.id === "missing" && result.missingInformation.length > 0 && (
              <span className="tab-count tab-count-warn">{result.missingInformation.length}</span>
            )}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
        className="result-tab-panel"
      >
        {activeTab === "summary" && <SummaryContent result={result} />}
        {activeTab === "discrepancies" && (
          <DiscrepanciesContent discrepancies={result.discrepancies} />
        )}
        {activeTab === "comparison" && (
          <ComparisonContent comparisonTable={result.comparisonTable} result={result} />
        )}
        {activeTab === "missing" && (
          <MissingContent missingInformation={result.missingInformation} />
        )}
        {activeTab === "facts" && <FactsContent result={result} />}
      </div>
      <div className="analysis-id">ANALYSIS ID <span>{result.analysisId}</span></div>
    </div>
  );
}

export default ResultsView;
