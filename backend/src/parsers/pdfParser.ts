import { extractText } from "unpdf";
import { DocumentParseError } from "./DocumentParseError";
import type { ParsedSegment, UploadedDocument } from "./types";

export async function parsePdf(
  file: UploadedDocument,
): Promise<ParsedSegment[]> {
  if (file.buffer.length === 0) {
    throw new DocumentParseError("The uploaded document is empty.");
  }

  if (file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new DocumentParseError("The uploaded PDF has an invalid signature.");
  }

  try {
    const { text } = await extractText(new Uint8Array(file.buffer), {
      mergePages: false,
    });
    const pages = Array.isArray(text) ? text : [text];
    const segments = pages.flatMap((page, index) => {
      const trimmed = page.trim();
      return trimmed ? [{ location: `Page ${index + 1}`, text: trimmed }] : [];
    });

    if (segments.length === 0) {
      throw new DocumentParseError("The uploaded PDF contains no readable text.");
    }

    return segments;
  } catch (error) {
    if (error instanceof DocumentParseError) {
      throw error;
    }

    throw new DocumentParseError("Unable to read PDF document.");
  }
}
