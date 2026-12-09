import { Router, type ErrorRequestHandler } from "express";
import multer from "multer";
import database from "../db/client";
import { uploadDocuments } from "../middleware/upload";
import { DocumentParseError } from "../parsers/DocumentParseError";
import { analyzeDocuments } from "../services/analysisPipeline";

class ApiRequestError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export const router = Router();

router.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

router.post(
  "/analyze",
  uploadDocuments,
  async (request, response, next) => {
    try {
      const files = Array.isArray(request.files) ? request.files : [];
      if (files.length === 0) {
        throw new ApiRequestError("Upload at least one document.");
      }

      const instruction = request.body?.instruction;
      if (typeof instruction !== "string" || !instruction.trim()) {
        throw new ApiRequestError("An instruction is required.");
      }

      const result = await analyzeDocuments(files, instruction.trim());
      response.status(201).json(result);
    } catch (error) {
      next(error);
    }
  },
);

router.get("/analyses/:id", (request, response, next) => {
  try {
    const row = database
      .prepare("SELECT result_json FROM analyses WHERE id = ?")
      .get(request.params.id) as { result_json: string | null } | undefined;

    if (!row?.result_json) {
      response.status(404).json({ error: "Analysis not found." });
      return;
    }

    response.json(JSON.parse(row.result_json));
  } catch (error) {
    next(error);
  }
});

export const routeErrorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  _next,
) => {
  if (error instanceof DocumentParseError || error instanceof ApiRequestError) {
    response.status(400).json({ error: error.message });
    return;
  }

  if (error instanceof multer.MulterError) {
    const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    response.status(statusCode).json({ error: error.message });
    return;
  }

  console.error(error);
  response.status(500).json({ error: "An unexpected error occurred." });
};
