import { DocumentParseError } from "./DocumentParseError";
import type { UploadedDocument } from "./types";

export function decodeTextDocument(file: UploadedDocument): string {
  if (file.buffer.length === 0) {
    throw new DocumentParseError("The uploaded document is empty.");
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
  } catch {
    throw new DocumentParseError("The uploaded document is not valid UTF-8 text.");
  }

  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
    throw new DocumentParseError("The uploaded document contains binary data.");
  }

  text = text.replace(/^\uFEFF/, "");
  if (!text.trim()) {
    throw new DocumentParseError("The uploaded document is empty.");
  }

  return text;
}
