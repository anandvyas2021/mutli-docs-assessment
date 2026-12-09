import "dotenv/config";
import multer from "multer";
import { extname } from "node:path";
import { DocumentParseError } from "../parsers/DocumentParseError";

const DEFAULT_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const configuredMaxFileSize = process.env.MAX_FILE_SIZE_BYTES;
const maxFileSizeBytes =
  configuredMaxFileSize === undefined
    ? DEFAULT_MAX_FILE_SIZE_BYTES
    : Number(configuredMaxFileSize);

if (
  !Number.isSafeInteger(maxFileSizeBytes) ||
  maxFileSizeBytes < 1 ||
  maxFileSizeBytes > DEFAULT_MAX_FILE_SIZE_BYTES
) {
  throw new Error(
    `MAX_FILE_SIZE_BYTES must be an integer between 1 and ${DEFAULT_MAX_FILE_SIZE_BYTES}.`,
  );
}

const allowedTypes: Record<string, ReadonlySet<string>> = {
  ".pdf": new Set(["application/pdf"]),
  ".csv": new Set([
    "text/csv",
    "application/csv",
    "application/vnd.ms-excel",
  ]),
  ".txt": new Set(["text/plain"]),
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeBytes,
    files: 10,
  },
  fileFilter: (_request, file, callback) => {
    const extension = extname(file.originalname).toLowerCase();
    const validMimeTypes = allowedTypes[extension];
    if (!validMimeTypes || !validMimeTypes.has(file.mimetype.toLowerCase())) {
      callback(
        new DocumentParseError(
          "Only matching .pdf, .csv, and .txt file extensions and MIME types are allowed.",
        ),
      );
      return;
    }

    callback(null, true);
  },
});

export const uploadDocuments = upload.array("documents", 10);
