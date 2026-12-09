import "dotenv/config";
import { z } from "zod";
import type { ParsedSegment } from "../parsers/types";
import type { ExtractedFact } from "../types/analysis";

export interface DocumentFactSheet {
  documentId: string;
  filename: string;
  truncated: boolean;
  facts: ExtractedFact[];
}

export interface StageTwoResult {
  consolidatedSummary: string;
  comparisonTable: Array<{
    field: string;
    values: Record<string, string | null>;
    sourceFactIds: string[];
  }>;
  discrepancies: Array<{
    description: string;
    severity: "low" | "medium" | "high";
    sourceFactIds: string[];
  }>;
  missingInformation: Array<{
    field: string;
    description: string;
    expectedFrom: string[];
    sourceFactIds: string[];
  }>;
}

export interface LlmProvider {
  extractFacts(
    documentId: string,
    filename: string,
    segments: ParsedSegment[],
  ): Promise<ExtractedFact[]>;
  compareFacts(
    instruction: string,
    factSheets: DocumentFactSheet[],
  ): Promise<StageTwoResult>;
}

const extractedFactSchema = z.object({
  facts: z.array(z.object({
    claim: z.string().trim().min(1),
    value: z.string().trim().min(1),
    location: z.string().trim().min(1),
    excerpt: z.string().trim().min(1),
  }).strict()),
}).strict();

const stageTwoSchema = z.object({
  consolidatedSummary: z.string().trim().min(1),
  comparisonTable: z.array(z.object({
    field: z.string().trim().min(1),
    values: z.record(z.string(), z.string().nullable()),
    sourceFactIds: z.array(z.string()),
  }).strict()),
  discrepancies: z.array(z.object({
    description: z.string().trim().min(1),
    severity: z.enum(["low", "medium", "high"]),
    sourceFactIds: z.array(z.string()),
  }).strict()),
  missingInformation: z.array(z.object({
    field: z.string().trim().min(1),
    description: z.string().trim().min(1),
    expectedFrom: z.array(z.string()),
    sourceFactIds: z.array(z.string()),
  }).strict()),
}).strict();

type RawFact = z.infer<typeof extractedFactSchema>["facts"][number];

function makeFact(
  documentId: string,
  filename: string,
  rawFact: RawFact,
  index: number,
): ExtractedFact {
  return {
    id: `${documentId}-fact-${index + 1}`,
    claim: rawFact.claim,
    value: rawFact.value,
    sources: [{
      documentId,
      filename,
      location: rawFact.location,
      excerpt: rawFact.excerpt,
    }],
  };
}

function mockExtractFacts(
  documentId: string,
  filename: string,
  segments: ParsedSegment[],
): ExtractedFact[] {
  const facts: ExtractedFact[] = [];

  for (const segment of segments) {
    const lines = segment.text.split(/\r\n|\n|\r/);
    for (const line of lines) {
      const value = line.trim();
      if (!value) {
        continue;
      }

      const labeledValue = value.match(/^([^:=|]{1,100})\s*[:=|]\s*(.+)$/);
      const claim = labeledValue?.[1].trim() || value.slice(0, 100);
      const factValue = labeledValue?.[2].trim() || value;
      facts.push(makeFact(documentId, filename, {
        claim,
        value: factValue,
        location: segment.location,
        excerpt: value.slice(0, 500),
      }, facts.length));
    }
  }

  return facts;
}

function mockCompareFacts(
  instruction: string,
  factSheets: DocumentFactSheet[],
): StageTwoResult {
  const allFacts = factSheets.flatMap((sheet) => sheet.facts);
  const factsByClaim = new Map<string, ExtractedFact[]>();

  for (const fact of allFacts) {
    const normalizedClaim = fact.claim.trim().toLowerCase();
    const grouped = factsByClaim.get(normalizedClaim) ?? [];
    grouped.push(fact);
    factsByClaim.set(normalizedClaim, grouped);
  }

  const comparisonTable = [...factsByClaim.entries()].map(([claim, facts]) => {
    const values: Record<string, string | null> = Object.fromEntries(
      factSheets.map((sheet) => [sheet.documentId, null]),
    );
    const sourceFactIds: string[] = [];
    for (const fact of facts) {
      for (const source of fact.sources) {
        values[source.documentId] = fact.value;
      }
      sourceFactIds.push(fact.id);
    }

    return {
      field: facts[0]?.claim ?? claim,
      values,
      sourceFactIds,
    };
  });

  const discrepancies = comparisonTable.flatMap((row) => {
    const distinctValues = new Set(
      Object.values(row.values).filter((value): value is string => value !== null),
    );
    if (distinctValues.size < 2) {
      return [];
    }

    return [{
      description: `Conflicting values were found for ${row.field}.`,
      severity: "medium" as const,
      sourceFactIds: row.sourceFactIds,
    }];
  });

  const kycFields = [
    { field: "Full name", pattern: /\b(full\s*name|name|applicant)\b/i },
    { field: "Date of birth", pattern: /\b(date\s*of\s*birth|birth\s*date|dob)\b/i },
    { field: "Address", pattern: /\b(address|residence|residential)\b/i },
    { field: "Government ID", pattern: /\b(government\s*id|identity\s*document|passport|national\s*id)\b/i },
    { field: "KYC evidence", pattern: /\bkyc\b/i },
    { field: "Ultimate beneficial owner (UBO)", pattern: /\b(ultimate beneficial owner|beneficial owner|ubo)\b/i },
  ];
  const missingInformation = kycFields.flatMap(({ field, pattern }) => {
    const matchingFacts = allFacts.filter((fact) => pattern.test(fact.claim));
    const supplied = matchingFacts.some(
      (fact) => !/\b(not provided|missing|unknown|n\/a)\b/i.test(fact.value),
    );
    if (supplied) {
      return [];
    }

    return [{
      field,
      description: `Missing KYC information: ${field} was not identified in the provided documents.`,
      expectedFrom: factSheets.map((sheet) => sheet.filename),
      sourceFactIds: matchingFacts.map((fact) => fact.id),
    }];
  });

  return {
    consolidatedSummary: `Compared ${factSheets.length} document(s) and extracted ${allFacts.length} fact(s) according to this instruction: ${instruction}`,
    comparisonTable,
    discrepancies,
    missingInformation,
  };
}

function parseJsonContent(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new Error("The LLM provider returned invalid JSON.");
  }
}

function getRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function getStringProperty(
  value: unknown,
  property: string,
): string | undefined {
  const field = getRecord(value)?.[property];
  return typeof field === "string" ? field : undefined;
}

async function openAiJson(system: string, prompt: string): Promise<unknown> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is required when LLM_MODE=openai.");
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI request failed with HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("OpenAI returned an invalid response.");
  }
  const choices = getRecord(payload)?.choices;
  const firstChoice = Array.isArray(choices)
    ? getRecord(choices[0])
    : undefined;
  const content = getStringProperty(firstChoice?.message, "content");
  if (!content) {
    throw new Error("OpenAI returned no JSON content.");
  }
  return parseJsonContent(content);
}

async function geminiJson(system: string, prompt: string): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required when LLM_MODE=gemini.");
  }
  const model = encodeURIComponent(
    process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
  );
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`Gemini request failed with HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Gemini returned an invalid response.");
  }
  const candidates = getRecord(payload)?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error("Gemini returned no JSON content.");
  }
  const content = getRecord(candidates[0])?.content;
  const parts = getRecord(content)?.parts;
  if (!Array.isArray(parts)) {
    throw new Error("Gemini returned no JSON content.");
  }
  const responseText = parts
    .map((part) => getStringProperty(part, "text"))
    .filter((text): text is string => text !== undefined)
    .join("");
  if (!responseText) {
    throw new Error("Gemini returned no JSON content.");
  }
  return parseJsonContent(responseText);
}

function getMode(): "mock" | "openai" | "gemini" {
  const mode = process.env.LLM_MODE ?? "mock";
  if (mode === "mock" || mode === "openai" || mode === "gemini") {
    return mode;
  }
  throw new Error("LLM_MODE must be mock, openai, or gemini.");
}

async function requestJson(system: string, prompt: string): Promise<unknown> {
  const mode = getMode();
  if (mode === "openai") {
    return openAiJson(system, prompt);
  }
  if (mode === "gemini") {
    return geminiJson(system, prompt);
  }
  throw new Error("JSON requests are only available for hosted LLM providers.");
}

const provider: LlmProvider = {
  async extractFacts(documentId, filename, segments) {
    if (getMode() === "mock") {
      return mockExtractFacts(documentId, filename, segments);
    }

    const response = await requestJson(
      "Extract factual claims from exactly one document. Return JSON only with a facts array. Each fact must have claim, value, location, and a verbatim excerpt. Do not infer information absent from the document.",
      JSON.stringify({
        task: "Extract facts for this document only.",
        document: { documentId, filename, segments },
        responseFormat: {
          facts: [{ claim: "string", value: "string", location: "string", excerpt: "string" }],
        },
      }),
    );
    const parsed = extractedFactSchema.parse(response);
    return parsed.facts.map((fact, index) =>
      makeFact(documentId, filename, fact, index),
    );
  },

  async compareFacts(instruction, factSheets) {
    if (getMode() === "mock") {
      return mockCompareFacts(instruction, factSheets);
    }

    const response = await requestJson(
      "Compare only the supplied per-document fact sheets and follow the user's instruction. Return JSON only with consolidatedSummary, comparisonTable, discrepancies, and missingInformation. In comparisonTable.values, use each supplied documentId as a key and include null when that document has no value for the field. Explicitly flag missing KYC information (such as full name, date of birth, address, and government ID). Cite only supplied sourceFactIds. Do not invent facts.",
      JSON.stringify({
        instruction,
        factSheets,
        responseFormat: {
          consolidatedSummary: "string",
          comparisonTable: [{
            field: "string",
            values: { documentId: "string or null" },
            sourceFactIds: ["string"],
          }],
          discrepancies: [{
            description: "string",
            severity: "low | medium | high",
            sourceFactIds: ["string"],
          }],
          missingInformation: [{
            field: "string",
            description: "string",
            expectedFrom: ["filename"],
            sourceFactIds: ["string"],
          }],
        },
      }),
    );
    return stageTwoSchema.parse(response);
  },
};

export function getLlmProvider(): LlmProvider {
  getMode();
  return provider;
}
