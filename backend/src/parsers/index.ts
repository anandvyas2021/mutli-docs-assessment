import { extname } from "node:path";
import { DocumentParseError } from "./DocumentParseError";
import { parseCsv } from "./csvParser";
import { parsePdf } from "./pdfParser";
import type { ParsedSegment, UploadedDocument } from "./types";
import { parseTxt } from "./txtParser";

export { DocumentParseError } from "./DocumentParseError";
export type { ParsedSegment, UploadedDocument } from "./types";
export { parseCsv } from "./csvParser";
export { parsePdf } from "./pdfParser";
export { parseTxt } from "./txtParser";

export async function parseDocument(
  file: UploadedDocument,
): Promise<ParsedSegment[]> {
  switch (extname(file.originalname).toLowerCase()) {
    case ".pdf":
      return parsePdf(file);
    case ".csv":
      return parseCsv(file);
    case ".txt":
      return parseTxt(file);
    default:
      throw new DocumentParseError("Unsupported document type.");
  }
}
