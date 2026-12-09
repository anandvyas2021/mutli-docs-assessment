import "dotenv/config";
import { randomUUID } from "node:crypto";
import database from "../db/client";
import { parseDocument } from "../parsers";
import type { ParsedSegment, UploadedDocument } from "../parsers/types";
import type {
  AnalysisResult,
  ComparisonRow,
  Discrepancy,
  MissingInformationItem,
  Source,
} from "../types/analysis";
import { chunkDocument } from "./chunker";
import {
  getLlmProvider,
  type DocumentFactSheet,
} from "./llmProvider";

interface PreparedDocument {
  documentId: string;
  filename: string;
  content: string;
  truncated: boolean;
  segments: ParsedSegment[][];
}

function uniqueSources(facts: DocumentFactSheet["facts"]): Source[] {
  const sources = new Map<string, Source>();
  for (const fact of facts) {
    for (const source of fact.sources) {
      const key = `${source.documentId}\u0000${source.location}\u0000${source.excerpt}`;
      sources.set(key, source);
    }
  }
  return [...sources.values()];
}

export async function analyzeDocuments(
  files: UploadedDocument[],
  instruction: string,
): Promise<AnalysisResult> {
  const provider = getLlmProvider();
  const preparedDocuments: PreparedDocument[] = await Promise.all(
    files.map(async (file) => {
      const segments = await parseDocument(file);
      const chunked = chunkDocument(segments);
      return {
        documentId: randomUUID(),
        filename: file.originalname,
        content: chunked.chunks
          .flat()
          .map((segment) => segment.text)
          .join("\n"),
        truncated: chunked.truncated,
        segments: chunked.chunks,
      };
    }),
  );

  const factSheets: DocumentFactSheet[] = await Promise.all(
    preparedDocuments.map(async (document) => {
      const extractedFacts = (
        await Promise.all(
          document.segments.map((chunk) =>
            provider.extractFacts(
              document.documentId,
              document.filename,
              chunk,
            ),
          ),
        )
      ).flat();
      const facts = extractedFacts.map((fact, index) => ({
        ...fact,
        id: `${document.documentId}-fact-${index + 1}`,
      }));
      return {
        documentId: document.documentId,
        filename: document.filename,
        truncated: document.truncated,
        facts,
      };
    }),
  );

  const stageTwo = await provider.compareFacts(instruction, factSheets);
  const allFacts = factSheets.flatMap((sheet) => sheet.facts);
  const factById = new Map(allFacts.map((fact) => [fact.id, fact]));
  const resolveSources = (factIds: string[]): Source[] => {
    const sourceMap = new Map<string, Source>();
    for (const factId of factIds) {
      const fact = factById.get(factId);
      if (!fact) {
        continue;
      }
      for (const source of fact.sources) {
        sourceMap.set(
          `${source.documentId}\u0000${source.location}\u0000${source.excerpt}`,
          source,
        );
      }
    }
    return [...sourceMap.values()];
  };

  const comparisonTable: ComparisonRow[] = stageTwo.comparisonTable.map(
    ({ sourceFactIds, ...row }) => {
      const values = Object.fromEntries(
        preparedDocuments.map((document) => [
          document.documentId,
          row.values[document.documentId] ?? null,
        ]),
      );
      return {
        ...row,
        values,
        sources: resolveSources(sourceFactIds),
      };
    },
  );
  const discrepancies: Discrepancy[] = stageTwo.discrepancies.map(
    ({ sourceFactIds, ...discrepancy }) => ({
      id: randomUUID(),
      ...discrepancy,
      sources: resolveSources(sourceFactIds),
    }),
  );
  const missingInformation: MissingInformationItem[] =
    stageTwo.missingInformation.map(({ sourceFactIds, ...item }) => ({
      id: randomUUID(),
      ...item,
      sources: resolveSources(sourceFactIds),
    }));

  const result: AnalysisResult = {
    analysisId: randomUUID(),
    facts: allFacts,
    consolidatedSummary: stageTwo.consolidatedSummary,
    comparisonTable,
    discrepancies,
    missingInformation,
    documents: preparedDocuments.map(({ documentId, filename, truncated }) => ({
      documentId,
      filename,
      truncated,
    })),
    sources: uniqueSources(allFacts),
  };

  const persist = database.transaction(() => {
    database
      .prepare("INSERT INTO analyses (id, result_json) VALUES (?, ?)")
      .run(result.analysisId, JSON.stringify(result));
    const insertDocument = database.prepare(
      "INSERT INTO documents (id, analysis_id, filename, content) VALUES (?, ?, ?, ?)",
    );
    for (const document of preparedDocuments) {
      insertDocument.run(
        document.documentId,
        result.analysisId,
        document.filename,
        document.content,
      );
    }
  });
  persist();

  return result;
}
