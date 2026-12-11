# Project: Export Unicode Rendering Fix (NexusWealth / Expense Manager)

## Overview
Fix non-English/Unicode character rendering (mojibake/garbled text) in exported files—specifically PDF exports (`NexusWealth - Financial Summary`), plus ensure ZWJ ligature preservation in CSV/XLSX/PDF exports—and release as v3.1.4 per `AGENTS.md`.

## Architecture
- **Frontend (`frontend/`)**: `DeviceImportExportModal.jsx` requests `GET /api/sync/export?format=...` with `responseType: 'blob'` and passes the binary `Blob` byte-for-byte to `mobileFileUtils.js:downloadOrShareFile` (Capacitor `Filesystem`/`Share`, Web Share API, or `<a download>`). No frontend export generation occurs.
- **Backend (`backend/`)**: `syncRoutes.js` (`GET /api/sync/export`) -> `syncExportImportController.js:exportData` generates:
  - **JSON**: `JSON.stringify` (UTF-8)
  - **CSV**: UTF-8 BOM (`\uFEFF`) + `Content-Type: text/csv; charset=utf-8`
  - **XLSX**: `ExcelJS` workbook (UTF-8 XML)
  - **PDF**: `pdfkit-table` / `pdfkit` (currently uses Standard 14 `Helvetica` / `Helvetica-Bold`, which only supports WinAnsi/Latin-1 and causes mojibake for non-English scripts).
- **Sanitization (`backend/services/exportImportService.js`)**: `stripEmojis` currently strips `\u200D` (ZWJ) unconditionally, which can break Indic/Arabic ligatures.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | PDF Unicode Font Embedding & Script Support | Bundle/register Unicode `.ttf` fonts (Latin, Bengali, Arabic, Devanagari, CJK, etc.) in `backend/` and replace `Helvetica`/`Helvetica-Bold` in `syncExportImportController.js` | M1 (Single Cycle) | Survey 1 & 2 |
| 2 | Emoji/ZWJ Sanitization Fix | Refine `stripEmojis` in `backend/services/exportImportService.js` so `\u200D` is preserved in non-emoji text (Indic/Arabic ligatures) | M1 (Single Cycle) | Survey 2 |
| 3 | Export Unicode Test Suite | Add Vitest tests in `backend/tests/exportUnicode.test.js` covering PDF, CSV, XLSX, JSON with non-English scripts | M1 (Single Cycle) | Survey 3 |
| 4 | Release Version Bump & Notes | Bump `3.1.3` -> `3.1.4` in all 4 locations (`frontend/package.json`, `appUpdateManager.js`, `appVersionController.js` lines 38-40 & 95-97, `RELEASE_NOTES.md`) | M1 (Single Cycle) | Survey 3 / AGENTS.md |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | M1: Export Unicode Fix & Release | Features 1-4 (single Explorer -> Worker -> Reviewer cycle) | none | DONE |

## Code Layout
- `backend/assets/fonts/` — Bundled Unicode `.ttf` fonts for PDFKit
- `backend/controllers/syncExportImportController.js` — PDF export generation (`exportData`)
- `backend/services/exportImportService.js` — `stripEmojis` helper
- `backend/tests/exportUnicode.test.js` — Vitest unit/integration tests for Unicode exports
- `frontend/package.json`, `frontend/src/utils/appUpdateManager.js`, `backend/controllers/appVersionController.js`, `RELEASE_NOTES.md` — Version sync (`3.1.4`)
