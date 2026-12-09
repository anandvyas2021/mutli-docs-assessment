import { parse } from "csv-parse/sync";
import { DocumentParseError } from "./DocumentParseError";
import type { ParsedSegment, UploadedDocument } from "./types";
import { decodeTextDocument } from "./validation";

export function parseCsv(file: UploadedDocument): ParsedSegment[] {
  const text = decodeTextDocument(file);

  let rows: string[][];
  try {
    rows = parse(text, { bom: true, skip_empty_lines: true });
  } catch {
    throw new DocumentParseError("Unable to read CSV document.");
  }

  const segments = rows.flatMap((row, index) => {
    const values = row.map((value) => value.trim());
    if (values.every((value) => value.length === 0)) {
      return [];
    }

    return [{ location: `Row ${index + 1}`, text: values.join(" | ") }];
  });

  if (segments.length === 0) {
    throw new DocumentParseError("The uploaded document is empty.");
  }

  return segments;
}
