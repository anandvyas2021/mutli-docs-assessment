export interface Source {
  documentId: string;
  filename: string;
  location: string;
  excerpt: string;
}

export interface ExtractedFact {
  id: string;
  claim: string;
  value: string;
  sources: Source[];
}

export interface Discrepancy {
  id: string;
  description: string;
  severity: "low" | "medium" | "high";
  sources: Source[];
}

export interface ComparisonRow {
  field: string;
  values: Record<string, string | null>;
  sources: Source[];
}

export interface MissingInformationItem {
  id: string;
  field: string;
  description: string;
  expectedFrom: string[];
  sources: Source[];
}

export type MissiongInfoItem = MissingInformationItem;

export interface AnalyzedDocument {
  documentId: string;
  filename: string;
  truncated: boolean;
}

export interface AnalysisResult {
  analysisId: string;
  facts: ExtractedFact[];
  discrepancies: Discrepancy[];
  consolidatedSummary: string;
  comparisonTable: ComparisonRow[];
  missingInformation: MissingInformationItem[];
  documents: AnalyzedDocument[];
  sources: Source[];
}
