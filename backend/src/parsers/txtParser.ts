import { DocumentParseError } from "./DocumentParseError";
import { decodeTextDocument } from "./validation";
import type { ParsedSegment, UploadedDocument } from "./types";

export function parseTxt(file: UploadedDocument): ParsedSegment[] {
  const text = decodeTextDocument(file);
  const segments = text.split(/\r\n|\n|\r/).flatMap((line, index) => {
    const trimmed = line.trim();
    return trimmed ? [{ location: `Line ${index + 1}`, text: trimmed }] : [];
  });

  if (segments.length === 0) {
    throw new DocumentParseError("The uploaded document is empty.");
  }

  return segments;
}
