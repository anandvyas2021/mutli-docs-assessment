import "dotenv/config";
import type { ParsedSegment } from "../parsers/types";

const DEFAULT_MAX_CHARS_PER_DOC = 25_000;
const MAX_CHARS_PER_CHUNK = 4_000;

export interface ChunkedDocument {
  chunks: ParsedSegment[][];
  truncated: boolean;
  charCount: number;
}

function getMaxCharsPerDocument(): number {
  const configured = process.env.MAX_CHARS_PER_DOC;
  const maxChars = configured === undefined
    ? DEFAULT_MAX_CHARS_PER_DOC
    : Number(configured);

  if (!Number.isSafeInteger(maxChars) || maxChars < 1) {
    throw new Error("MAX_CHARS_PER_DOC must be a positive integer.");
  }

  return maxChars;
}

export function chunkDocument(
  segments: ParsedSegment[],
  maxChars = getMaxCharsPerDocument(),
): ChunkedDocument {
  if (!Number.isSafeInteger(maxChars) || maxChars < 1) {
    throw new Error("The document character limit must be a positive integer.");
  }

  const chunks: ParsedSegment[][] = [];
  let currentChunk: ParsedSegment[] = [];
  let currentChunkChars = 0;
  let charCount = 0;
  let truncated = false;

  const flushChunk = (): void => {
    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentChunkChars = 0;
    }
  };

  for (const segment of segments) {
    if (!segment.text.trim()) {
      continue;
    }

    const remaining = maxChars - charCount;
    if (remaining === 0) {
      truncated = true;
      break;
    }

    const acceptedText = segment.text.slice(0, remaining);
    charCount += acceptedText.length;
    if (acceptedText.length < segment.text.length) {
      truncated = true;
    }

    for (let offset = 0; offset < acceptedText.length;) {
      const availableChunkChars = MAX_CHARS_PER_CHUNK - currentChunkChars;
      if (availableChunkChars === 0) {
        flushChunk();
        continue;
      }

      const piece = acceptedText.slice(offset, offset + availableChunkChars);
      currentChunk.push({ location: segment.location, text: piece });
      currentChunkChars += piece.length;
      offset += piece.length;
      if (currentChunkChars === MAX_CHARS_PER_CHUNK) {
        flushChunk();
      }
    }

    if (truncated) {
      break;
    }
  }

  flushChunk();
  return { chunks, truncated, charCount };
}
