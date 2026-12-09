import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  DocumentParseError,
  parseDocument,
  type UploadedDocument,
} from "../parsers";
import type { AnalysisResult } from "../types/analysis";

let analyzeDocuments: typeof import("../services/analysisPipeline").analyzeDocuments;
let database: typeof import("../db/client").default;
let temporaryDirectory: string;

const repositoryRoot =
  basename(process.cwd()).toLowerCase() === "backend"
    ? resolve(process.cwd(), "..")
    : process.cwd();
const samplesDirectory = join(repositoryRoot, "samples");

function uploadedDocument(
  originalname: string,
  content: Buffer | string,
  mimetype: string,
): UploadedDocument {
  return {
    originalname,
    buffer: Buffer.isBuffer(content) ? content : Buffer.from(content),
    mimetype,
  };
}

function readSample(name: string, mimetype: string): UploadedDocument {
  return uploadedDocument(
    name,
    readFileSync(join(samplesDirectory, name)),
    mimetype,
  );
}

describe("document analysis pipeline", () => {
  beforeAll(async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "multidoc-analysis-"));
    process.env.DATABASE_PATH = join(temporaryDirectory, "pipeline.sqlite");
    process.env.LLM_MODE = "mock";
    process.env.MAX_CHARS_PER_DOC = "25000";

    ({ default: database } = await import("../db/client"));
    ({ analyzeDocuments } = await import("../services/analysisPipeline"));
  });

  afterAll(() => {
    database?.close();
    if (temporaryDirectory) {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  });

  it("rejects invalid-signature, corrupt, and binary-spoofed files", async () => {
    await expect(
      parseDocument(uploadedDocument("invalid.pdf", "not a PDF", "application/pdf")),
    ).rejects.toBeInstanceOf(DocumentParseError);
    await expect(
      parseDocument(
        uploadedDocument(
          "corrupt.pdf",
          "%PDF-this is not a readable PDF",
          "application/pdf",
        ),
      ),
    ).rejects.toMatchObject({ name: "DocumentParseError", statusCode: 400 });
    await expect(
      parseDocument(
        uploadedDocument(
          "spoofed.txt",
          Buffer.from([0x00, 0xff, 0x80, 0x01]),
          "text/plain",
        ),
      ),
    ).rejects.toMatchObject({ name: "DocumentParseError", statusCode: 400 });
  });

  it("reads the PDFKit licence sample with unpdf", async () => {
    const segments = await parseDocument(
      readSample("trade_licence_kyc.pdf", "application/pdf"),
    );
    const extractedText = segments.map((segment) => segment.text).join("\n");

    expect(segments[0]?.location).toBe("Page 1");
    expect(extractedText).toContain("Example Harbor Fabrication Ltd");
    expect(extractedText).toContain("2028-06-30");
  });

  it("detects intentional field mismatches and missing KYC/UBO evidence", async () => {
    const result: AnalysisResult = await analyzeDocuments(
      [
        readSample("loan_application.txt", "text/plain"),
        readSample("financials_2025.csv", "text/csv"),
        readSample("trade_licence_kyc.pdf", "application/pdf"),
      ],
      "Compare annual revenue, registered address, licence expiry, and missing KYC/UBO evidence.",
    );
    const discrepancyText = result.discrepancies
      .map((item) => item.description)
      .join("\n");
    const missingFields = result.missingInformation.map((item) => item.field);

    expect(discrepancyText).toContain("Annual Revenue");
    expect(discrepancyText).toContain("Registered Address");
    expect(discrepancyText).toContain("Licence Expiry Date");
    expect(missingFields).toContain("KYC evidence");
    expect(missingFields).toContain("Ultimate beneficial owner (UBO)");
    expect(result.documents).toHaveLength(3);
    expect(result.sources.length).toBeGreaterThan(0);
  });
});
