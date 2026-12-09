# Multi-document Underwriting Assessment

A local document-review workspace for comparing loan application materials. The included records are synthetic test fixtures and are not real customer data.

## Setup

Requirements: Node.js 22 or later and npm.

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Install both applications:

   ```powershell
   npm --prefix backend install
   npm --prefix frontend install
   ```

3. Generate the PDF fixture if it is missing or needs to be regenerated:

   ```powershell
   npm --prefix backend run samples:generate
   ```

4. Run checks:

   ```powershell
   npm --prefix backend run build
   npm --prefix backend test
   npm --prefix frontend run build
   ```

5. Start the backend and frontend in separate terminals:

   ```powershell
   npm --prefix backend run dev
   ```

   ```powershell
   npm --prefix frontend run dev
   ```

   Open the Vite URL printed in the frontend terminal. Vite proxies `/api` requests to `http://localhost:4000`.

The default `LLM_MODE=mock` needs no provider key. For hosted analysis, set `LLM_MODE=openai` with `OPENAI_API_KEY`, or `LLM_MODE=gemini` with `GEMINI_API_KEY`, in the local `.env` file. Model names can be overridden with `OPENAI_MODEL` and `GEMINI_MODEL`.

## Architecture

- **Frontend (`frontend/`)**: React and Vite provide preset selection, multi-file upload, progress feedback, tabbed results, source citations, and Markdown/JSON export.
- **Upload and parsers (`backend/src/middleware/`, `backend/src/parsers/`)**: Multer holds up to ten uploads in memory, with a 5 MB per-file limit. PDF, CSV, and UTF-8 text are parsed into page-, row-, or line-tagged segments.
- **Chunking (`backend/src/services/chunker.ts`)**: Each document is capped independently by `MAX_CHARS_PER_DOC`; results expose whether a document was truncated.
- **Two-stage analysis (`backend/src/services/`)**: Stage 1 extracts a separate fact sheet for each document. Stage 2 receives only those fact sheets and the underwriting instruction, then produces the consolidated summary, comparison table, discrepancies, and missing-information findings. It does not merge raw documents into one prompt.
- **Persistence (`backend/src/db/`)**: Better SQLite stores each analysis result and its document records. `GET /api/analyses/:id` retrieves saved results.
- **HTTP API (`backend/src/routes/analyze.ts`)**:
  - `GET /api/health`
  - `POST /api/analyze` with multipart `documents` files and an `instruction` field
  - `GET /api/analyses/:id`

## Assumptions

- Uploads are limited to PDF, CSV, and plain-text files; browser MIME and extension checks are convenience checks, not proof of file safety.
- The default character limit is 25,000 extracted characters per document. The upload limit is ten files at 5 MB each.
- The mock provider is deterministic and intended for local demos and tests, not credit decisions.
- CSV rows use their parsed logical row number as the source location. PDF citations use page numbers, and text citations use line numbers.
- The synthetic records intentionally disagree on annual revenue, registered address, and licence expiry. KYC and UBO evidence is marked missing.

## Completed Functionality

- Vite/React/TypeScript frontend with personal-credit, SME working-capital, and commercial-property underwriting presets.
- Multiple PDF, CSV, and TXT file uploads with file-size/type feedback.
- Independently extracted facts, followed by a separate AI interpretation and comparison stage.
- Summary, discrepancies, comparison table, missing information, and extracted-facts tabs.
- Expandable source badges containing filename, page/line/row location, and excerpt.
- Copy as Markdown and Copy as JSON.
- SQLite persistence and retrieval, mock analysis, OpenAI JSON mode, and Gemini JSON mode.
- Three synthetic sample documents and Vitest coverage for invalid/corrupt files, PDF readability, discrepancies, and missing KYC/UBO evidence.

## Limitations

- PDF parsing extracts embedded text; it does not OCR scanned pages or guarantee faithful table reconstruction.
- The mock analyzer uses deterministic heuristics and does not provide production-grade entity resolution or semantic comparison.
- Hosted model responses can still omit or misinterpret evidence. Source citations and findings require human verification.
- No authentication, authorization, rate limiting, malware scanning, retention workflow, or multi-user tenant isolation is implemented.
- SQLite is configured for a local single-instance workflow, not a horizontally scaled production deployment.

## Security

- Keep `.env` and provider credentials local; never commit secrets. The root `.gitignore` excludes environment files except `.env.example`.
- Upload validation includes size, file-count, extension, MIME, PDF signature, UTF-8, and binary-content checks. These checks reduce common mistakes but are not a substitute for malware scanning or sandboxing.
- Uploaded data is held in memory during parsing and extracted document content/results are persisted in the local SQLite database. Protect and delete that database according to your data-retention requirements.
- Hosted LLM modes transmit each document's bounded extracted text to the selected provider during Stage 1, and send fact sheets plus the instruction during Stage 2. Review provider terms, privacy settings, regional processing, and organizational approval before using sensitive data.
- Treat all outputs as decision support; verify material conclusions against original records and apply required human underwriting controls.

## Productionisation

Before production use, add authentication and role-based access, transport security, request rate and concurrency limits, malware scanning, encrypted storage, retention/deletion controls, audit trails, database migrations/backups, provider timeouts/retries, observability, and deployment health checks. Add a privacy/compliance review for the chosen LLM provider and jurisdiction. Evaluate parser and model accuracy against representative, consented documents and require human approval for lending decisions.

## GitHub Copilot Disclosure

GitHub Copilot assisted with scaffolding and implementation of this project and its documentation. The sample names, addresses, identifiers, and financial values are fictional; no real applicant or business records are included.
