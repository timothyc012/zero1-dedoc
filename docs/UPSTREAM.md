# Upstream and fork boundary

Zero1 Dedoc is a GitHub fork of [chrisryugj/kordoc](https://github.com/chrisryugj/kordoc), starting from commit `878b7009a97a1e7d0f37e304ad2046b6d7916818` (v4.16.1, 2026-09-29). The full commit history is retained. Kordoc's MIT license, original copyright notice, and the attributions in `NOTICE` and `THIRD_PARTY/` remain part of this fork.

The first Zero1 Dedoc changes are:

- A page-counter-aware PDF header classifier that keeps numbered form titles while removing genuine printed page numbers.
- Geometry-based arbitration that lets a complete ruled table take precedence over coarser overlapping text clips.
- A cross-page table boundary for a new document title printed inside the next ruled table.
- A separate `zero1-dedoc` npm/CLI/MCP identity that can coexist with Kordoc's binaries.

The API and intermediate representation are otherwise inherited. The `plugins/kordoc` directory and `.claude-plugin` marketplace remain **upstream snapshots**. They are not a Zero1 Dedoc plugin release; their Kordoc names and upstream links are intentionally retained until that distribution surface is separately adapted and verified.

Upstream updates should be fetched from the `upstream` Git remote and reviewed as normal code changes. Never overwrite the fork's quality gates with new upstream benchmark scores. Re-run the fixed German inputs, the public 200-document benchmark, and the Korean regression suite after each merge. Record the exact input and source commits for comparisons.

## Fetched reference: 2026-09-29

Upstream v4.16.3 (`bb71f7fb0bf51dd456d27505a8c04772df182144`) has been fetched and checked out in a separate reference clone. The generation-image access fix (`1a70bc1`) and superscript/subscript plus PDF author-line support (`cc1fca2`) are now incorporated into Zero1 Dedoc with `git cherry-pick -x`; release metadata and Kordoc package identity were kept out of the fork. The [Office/PDF improvement plan](plans/2026-09-29-office-pdf-improvements.md) records the exact commits, source references, conflict boundaries, and validation gates. The current user-requested corpus scope is Office, PDF, and German/English scans; it excludes dedicated HWP corpus evaluation.

## Full merge: upstream v4.24.38 (2026-11-02)

Branch `claude/upstream-sync-v4.24.38` merges `upstream/main` `d4050eac` (v4.24.38) into the fork with a normal merge commit, so the merge base moves forward and later syncs only see newer upstream commits. Earlier syncs (#21, #23) were selective ports and left the merge base at v4.16.1; by this point the fork was 1,057 upstream commits behind and a trial merge showed 58 conflicting files. The fork does not send changes back upstream.

Conflict policy: when a fork change was itself a port of upstream (v4.16.3 script tags, image-path confinement, page-boundary paragraphs, CLI parts of #23), the current upstream code wins. Genuine fork features are re-applied on top of upstream's code.

Kept from the fork:

- `ocrLanguage` (`korean`·`en`·`de`, aliases accepted). It selects a model set in `src/ocr/models.ts` (`languageModels`); explicit `ocrDet`/`ocrRec`/`ocrRecDict` override it. The models stay in the same cache folders (`ppocr/en`, `ppocr/de-v6`).
- The German PP-OCRv6 path as a separate engine, `src/ocr/engine-v6.ts` (`GermanOcrEngine`): oriented detector boxes, affine crops, the alphabet embedded in the rec model, CTC prefix beam, GPU-first execution with CPU fallback, and the CPU thread budget. `src/ocr/engine.ts` keeps upstream's code and only dispatches generation-6 selections there, which keeps future conflicts in `engine.ts` small. Measured before this merge: running the same v6 models through upstream's local-model options read 0 of 6 dense receipt item lines, against 5 of 6 on the fork path.
- PDF-point OCR lines for text-layer consumers. Upstream's `ParseSuccess.ocrLines` (per-page raster boxes) is the public shape now. The PDF parser adds each page's `view` and `rotate`, and `ocrLinesInPdfSpace()` converts the result into the fork's `PdfOcrLine` contract: unrotated user space, bottom-left origin, with `angle` (`tests/zero1-ocr-pdf-space.test.ts`). Zero1 PDF and scan2pdf call this helper instead of reading `ocrLines` directly.
- A full-page OCR that reads nothing is reported as `OCR_FAILED` and does not replace the page text.
- Identity (`zero1-dedoc` name, CLI name, MCP setup without an npx fallback), `--ocr-language`, the worker's OCR-off default, Windows drive-letter image paths, XLS/XLSX `includeCellProvenance`, and the PPTX group reading order, notes boxes and picture warnings (on top of upstream's PPTX parser).

Dropped in favour of upstream, by decision:

- The CLI lazy-load split and its startup-boundary tests (`tests/cli-startup-boundaries.test.ts` and its fixtures). `src/parse.ts` is now a re-export shim of `index.ts`; upstream rebuilt the CLI around batch workers that import `index.ts`.
- Detection tiling and multi-pass merging for the Korean/English engine (`detection-tiles.ts`). German pages use the v6 path.
- The fork's cooperative OCR cancellation and late-result draining in `pdf-ocr.ts` (`tests/pdf-ocr-lifecycle.test.ts`). Upstream's loop already closes PDFium in `finally` and only records lines from pages that finished.
- The fork's model download single-flight and its test (`tests/model-preparation-concurrency.test.ts`, which hung against the new implementation). Upstream added its own concurrent-download protection, covered by `tests/model-concurrent-download.test.ts` and `tests/model-download-cleanup.test.ts`.

## Full merge: upstream v4.24.63 (2026-11-11)

Branch `codex/upstream-4-24-63` merges `upstream/main` `a71bdba` (v4.24.63) into the fork as a normal merge commit; the merge base moves from `d4050eac` (v4.24.38). 165 upstream commits landed, including the OCR page-orientation detection (`pageRotation`), the Rust `xml-flat` XML reader replacing `@xmldom/xmldom`, the gVisor sandbox worker (`KORDOC_SANDBOX=gvisor`), QR-code reading (`zxing-wasm`), HTML cell links, and Office hardening fixes.

Conflict policy was unchanged: upstream code wins where it supersedes a fork port; fork features are re-applied on top. 12 files conflicted (`CHANGELOG.md`, `README.md`, `package*.json`, `src/ocr/{crop,engine,models,pdf-ocr}.ts`, `src/pdf/page-blocks.ts`, `src/pptx/parser.ts`, `src/xlsx/{parser,sheet-blocks}.ts`).

Kept from the fork:

- `ocrLanguage` routing including German (`de`), the generation-6 dispatch in `src/ocr/engine.ts`, and `src/ocr/engine-v6.ts` untouched.
- `ocrLinesInPdfSpace()` and `PdfOcrLine`; it now also undoes upstream's quarter-turn `pageRotation` before mapping to PDF space.
- `includeCellProvenance` (XLS/XLSX), PPTX group reading order, notes boxes and picture warnings, `--ocr-language`, the worker's OCR-off default, and the `zero1-dedoc` identity. `server.json` keeps the upstream registry name by convention and follows the upstream version.

Post-merge review fixes on top of the conflict resolution:

- Full-page OCR on quarter-turned rasters (PDF and image inputs) returned blocks in the corrected raster's coordinates while `ocrLines` reported original-frame lines; `restoreOcrPageOrientation()` now maps block, nested-block, caption, footnote and table-cell boxes back to the original orientation, preserving reading order.
- `ocrLinesInPdfSpace()` undid the quarter turn with pixel-index math (`W−1−y`), off by one raster pixel; it now uses continuous box-edge transforms.

## Full merge: upstream v4.25.0 (2026-11-18)

Branch `claude/zeroon-office-connection-ec6ef8` merges `upstream/main` `6fa11788` (v4.25.0) into the fork as a normal merge commit; the merge base moves from `a71bdba9` (v4.24.63). 128 upstream commits landed. The largest change is the PDF text-layer engine: pdf.js (`pdfjs-dist`) is replaced at runtime by hayro compiled to wasm (`src/pdf/hayro-pdf.wasm`, committed, so `npm ci && npm run build` needs no Rust toolchain). OCR and formula rasters still use PDFium. Other additions: HWP 5.0 save (`generate -o x.hwp`), PDF layout measuring for report generation (`measure`, `generate --layout`), image normalisation for LLM APIs, more image input formats, and Hancom automation hardening.

15 files conflicted (`CHANGELOG.md`, `README.md`, `package*.json`, `scripts/sync-meta.mjs`, `src/cli.ts`, `src/mcp.ts`, `src/mcp/{shared,tools-parse}.ts`, `src/ocr/image-ocr.ts`, `src/pdf/{cell-extract,parser,table-grid}.ts`, `src/shared/generate-images.ts`, `tests/pdf-nonhancom.test.ts`). The policy was unchanged.

Kept from the fork:

- Identity: package name and bins, CLI and MCP descriptions, PPTX in the MCP parse extensions, and `sync-meta` without MCP registry or plugin version sync (no `mcpName`). The inherited `plugins/kordoc` snapshot now reads v4.25.0.
- PDF page frames for `ocrLinesInPdfSpace()`: the parser now takes `view` and `rotate` from hayro (`doc.pageView`, `doc.pageRotate`) instead of the pdf.js page.
- The caption-in-gap split (`gapText`) in `mergeAdjacentGrids`, combined with upstream's new 10pt limit for two closed boxes (`CLOSED_BOX_GAP`). `tests/pdf-table-gap-caption.test.ts` now uses an 8pt gap so the caption rule is still exercised.
- `imageOcrItemsToBlocks()` with the quarter-turn restore, now taking upstream's page number.

Measured on the merge (Node 26.12.0, macOS arm64):

- `npm run typecheck` passes; `npm test`: 5,366 tests, 5,337 pass, 25 skipped, 3 failures fixed after the merge (two test expectations above and a doubled `file:` URL in `tests/stdout-channel.test.ts`), then the three files pass.
- Zero1 Office's bundled OCR bridge (`zero1-dedoc-ocr.mjs`, German) on three local scans: `ocrLines` JSON and Markdown identical before and after.
- 25 local text-layer PDFs: 16 identical, 9 changed; 7 of the changes match pure upstream v4.25.0 exactly (number spacing, escaped `---` lines, form field values). One guidebook PDF loses 17 bullet-list "tables" (upstream also gives 0). The remaining differences from pure upstream are fork heading and header rules.
- CLI convert (docx, xlsx), `generate` to HWPX and re-parse, and the MCP server (22 tools, `initialize` reports `zero1-dedoc` 4.25.0-zero1.1) work.
- hayro's `pageView`/`pageRotate` equal pdf.js `page.view`/`page.rotate` on pages turned 90°, 180° and 270° with a CropBox offset, so OCR text layers keep their position.
- Bridge `preflight` (text PDF, scan, 483- and 384-page PDFs), Korean OCR through the bridge, scan2pdf's `ocr_lines.mjs`, PNG OCR, `sync-meta --check` and `check-notices` pass. Parse time on the 25 PDFs without other load: 14.5 s before, 14.1 s after.

Not run: the public ODL 200-document benchmark and `bench:german-smoke` (inputs are not on this machine), and the private Korean corpus gate (`bench/corpus` absent).

Known consequence: Zero1 PDF's `scripts/build-pdf-table-parser.sh` requires `node_modules/pdfjs-dist` assets and imports `PDFJS_DOCUMENT_OPTIONS`, neither of which exists after this merge. The already-built, hash-pinned table parser bundled in the app keeps working; rebuilding it needs a separate update of that script.

## Full merge: upstream v4.25.5 (2026-11-23)

Branch `claude/upstream-sync-v4.25.5` merges `upstream/main` `35573ec1` (v4.25.5) into the fork as a normal merge commit; the merge base moves from `6fa11788` (v4.25.0). 25 upstream commits landed: `ocrLineCandidates` (top reading candidates per OCR line), `pageImages` (the rasters OCR read, PNG or lossless WebP), OcrProvider figure-region OCR and figure text in table cells, the handwriting rec v1.2.0 with its own dictionary, `fill -o x.hwp` writing HWP 5, async input reads in `parse-worker`, the `--layout` guard, and an opt-in person/address model for `redact` (`schift-ko-pii-ax-v1`). The redact model downloads through `ensureModelsIn` in `src/pdf/formula/models.ts`, so outbound traffic still has only the two guarded call sites.

11 files conflicted (`CHANGELOG.md`, `README.md`, `package*.json`, `sdk/python/tests/test_contract.py`, `src/cli/convert.ts`, `src/ocr/{image-ocr,models,options,pdf-ocr}.ts`, `src/pdf/parser.ts`). The policy was unchanged.

Kept from the fork:

- `ocrLanguage` validation and CLI option alongside upstream's `ocrLineCandidates` and `pageImages`.
- Language-profile model selection; `ocrRec: "handwriting"` now takes upstream's v1.2.0 dictionary. The handwriting fallback takes upstream's v1.0 rec and keeps the fork rule that a German (generation 6) selection falls back to the default det and dictionary.
- A full-page OCR that reads nothing stays `OCR_FAILED` from `runPdfOcr` (no duplicate warning). Such a page also gets no `pageImages` entry; pages that read text do.
- PDF page frames (`view`, `rotate`) for `ocrLinesInPdfSpace()`, now passed together with upstream's page-raster sink.
- `pageRotation` on image OCR lines and `imageOcrItemsToBlocks()`, now also returning the raster.
- The fork README; the inherited `plugins/kordoc` snapshot reads v4.25.5 (`tests/release-metadata.test.ts` follows it).

Measured on the merge (Node 26.12.0, macOS arm64):

- `npm run typecheck` passes. `npm test`: 5,446 tests, 5,418 pass, 26 skipped, 1 failure (the plugin snapshot version expectation above), which passes after the test update.
- `sync-meta --check` and `check-notices` pass.
- Zero1 Office's OCR bridge (`zero1-dedoc-ocr.mjs`, German) on three local scans: `ocrLines` JSON and Markdown identical before and after. 12 local text-layer PDFs (invoices, tax notices, CORDIS reports, a lease draft, a Korean guide, the CID-font fixture): Markdown identical before and after.

Not run: the public ODL 200-document benchmark and `bench:german-smoke` (the hash-pinned inputs are not on this machine), and the corpus gates (`bench/corpus` absent; `verify-pages --gate` reports the corpus empty). `redact-bench --gate` passes on its synthetic track. `@rhwp/core` stays at 0.9.0 in the lockfile, as upstream's lockfile has it; 0.9.1 is the latest release.

## Full merge: upstream v4.25.24 (2026-11-27)

Branch `codex/upstream-sync-v4.25.24` merges `upstream/main` `cca2bbf8` (v4.25.24) into the fork as a normal merge commit; the merge base moves from `35573ec1` (v4.25.5). 73 upstream commits landed: OCR per-character confidence, boxes and alternatives (`ocrChars`), perspective dewarp (rows sheared back per text-line skew, `OcrPageLines.dewarp`), checkbox reading, splitting touching multi-line boxes, per-mille; PDF nested-table continuation, cell boxes on every table cell (`cells[r][c].bbox`), cross-page cell word joins, merged header-cell tables, page-border frames, vector bullets, statute word-joining dictionaries; HWPX tracked deletions and print settings; footnote patching; async PDF image compression; the DP-Bench baseline.

14 files conflicted (`CHANGELOG.md`, `README.md`, `docs/usage{,-en}.md`, `package*.json`, `src/cli/convert.ts`, `src/ocr/{engine,image-ocr,options,pdf-ocr}.ts`, `src/pdf/{line-wrap,table-grid}.ts`, `src/types.ts`). The policy was unchanged.

Kept from the fork:

- `ocrLanguage` in option validation, the CLI and the handwriting-fallback rule (Korean only), next to upstream's `ocrChars`.
- The German v6 engine import in `src/ocr/engine.ts`; `pageRotation` on OCR lines (image and PDF), now beside upstream's `dewarp`.
- `dropCoarseClipGrids` in `src/pdf/table-grid.ts`, beside upstream's new gutter-column rule in `enforceMinWidth`.
- The PPTX branch of the MCP metadata tool, which reports a failed parse as an error; upstream's added `pptx` label in the generic branch was dropped because it could never run.
- The fork README; the inherited `plugins/kordoc` snapshot reads v4.25.24 (`tests/release-metadata.test.ts` follows it).

New on top of the merge: `ocrLinesInPdfSpace()` undoes the row dewarp (`y₀ = y + (x − cx)·tan θ(y)`, angle `−θ(y)`), covered by a new case in `tests/zero1-ocr-pdf-space.test.ts`. Without it, text layers on flattened photo pages land several points off their lines.

Measured on the merge (Node 26.12.0, macOS arm64):

- `npm run typecheck` and `npm run build` pass (no esbuild warnings). `npm test`: 5,547 tests, 5,520 pass, 0 fail, 26 skipped, 1 todo (hayro#1810).
- `sync-meta --check` and `check-notices` pass.
- Zero1 Office's OCR bridge (`zero1-dedoc-ocr.mjs`) against the main checkout's `dist` (still a v4.25.0 build): five image-only PDFs made from local documents (three German pages, one Korean page, and the repository's `image-only-scan.pdf`) give identical `ocrLines` text and Markdown. A German page with an 8% keystone warp now dewarps: word recall against the straight page goes from 0.872 to 0.944, line angle error from 4.2° to 0.9° (median), and text-layer line centres stay within 0.4 pt (median; 10.4 pt without the new dewarp mapping). Text-layer PDFs: 14 German/English local documents give identical Markdown (six of them carry under 50 characters of text, so they say little). Five Korean ones (1–78 pages): three identical; two change in 24 lines in all, mostly upstream's word-joining dictionaries ("다 국적" → "다국적", "결정하고세금" → "결정하고 세금", one new miss "장소 다만" → "장소다만"), and one heading with a label row becomes a one-row table with empty cells ("독일의 4대 사회보장세 / 연금 실업 의료 간호"); not compared with pure upstream.
- The German v6 engine does not produce `ocrChars` or `ocrLineCandidates` (0 of 99 lines on a German page; 309 and 311 of 341 on a Korean page). Checkbox reading and the touching-line split are likewise in the Korean/English engine only.

Not run: the public ODL 200-document benchmark and `bench:german-smoke` (inputs are not on this machine), the corpus gates (`bench/corpus` absent), the DP-Bench baseline, scan2pdf's `ocr_lines.mjs`, DOCX/XLSX convert and MCP `initialize` on the new build, and the Python/Java SDK contract tests.

### Gates run after the v4.25.24 merge (2026-11-27)

- Public ODL 200-document benchmark (opendataloader-bench `main`, evaluator with `apted`, `beautifulsoup4`, `lxml`, `rapidfuzz` only): v4.25.5 build (`105e1f53`) overall 0.96500 → `bcbda399` 0.96504 (NID 0.96443 → 0.96444, TEDS 0.98053 → 0.98069, MHS 0.95315 → 0.95321). Two documents improve (`01030000000119` TEDS 0.993 → 1.0, `01030000000163` MHS 0.9145 → 0.9201), none get worse, 198 are unchanged.
- `bench:german-smoke`: the Ministry of Justice form PDF still matches its pinned hash. The Ministry of Finance republished the August 2026 tax PDF on 2026-10-15, so its hash (`e50a520a…`) no longer matches the pinned `1bbaae93…` and its gold rows (page 1 now 46 rows, not 47) fail on the v4.25.5 build as well. On both current files, v4.25.5 and `bcbda399` give identical Markdown and identical cells in all 33 tables. The pinned-hash gate itself stays unverified until the original file is restored.

## Full merge: upstream v4.25.31 (2026-11-28)

Branch `codex/upstream-sync-2026-11-28` merges `upstream/main` `3b3f9606` (v4.25.31) into the fork as a normal merge commit; the merge base moves from v4.25.24 (`cca2bbf8`). Thirty upstream commits landed: HWP 5.x patch support for body paragraphs and cell lines with Myers alignment; DOCX comments and endnotes; XLS/XLSX cell comments, spreadsheet shape text and hyperlinks; PPTX hyperlinks; chart and SmartArt extraction, including embedded Excel workbooks in HWP/HWPX; and updates to OCR perspective correction and ruling-line detection.

Ten files conflicted: `CHANGELOG.md`, `README.md`, `docs/usage.md`, `package.json`, `package-lock.json`, `src/mcp/tools-parse.ts`, `src/ocr/image-ocr.ts`, `src/pptx/parser.ts`, `src/types.ts`, and `src/xlsx/parser.ts`.

Kept from the fork:

- Zero1 package, CLI and MCP binary names; no upstream `mcpName`; package version follows the upstream base as `4.25.31-zero1.1`. `server.json` follows upstream v4.25.31, while the fork README remains in place.
- German v6 OCR, `ocrLanguage`, `pageRotation`, form-checkbox recognition and the PDF-space line contract. `ocrLinesInPdfSpace()` now reverses row dewarp before deskew when both `dewarp` and `deskewAngle` are present.
- XLS/XLSX `includeCellProvenance`, plus PPTX group visual ordering, notes, and missing-picture warnings.

The upstream charts, SmartArt, links, memos, comments, endnotes, HWP patch and OCR updates are included. The superseded `@xmldom/xmldom` dependency was removed with upstream's Rust XML reader.

Not run after this merge: typecheck, unit tests, the fixed German inputs, the public ODL 200-document benchmark, and the Korean regression corpus. Those results remain unverified for this sync.

## Full merge: upstream v4.25.40 (2026-12-03)

Branch `codex/upstream-sync-2026-12-03` starts from the unpushed v4.25.31 merge (`0aa21639`) and merges `upstream/main` `7c74e1b0` (v4.25.40) on top. Fifty-two upstream commits landed: large-angle photo straightening and upside-down detection for image OCR (`pageRotation: 180`), `KORDOC_ORT_PROVIDERS`, `kordoc serve`, PDF cell line joins and one-cell boxes inside table cells, form-field recognition for circled-number labels, redact of numbers split across cells, HWP 5.x patch fixes, chart cache bounds, and dependency security updates.

Seven files conflicted (`CHANGELOG.md`, `README.md`, `package.json`, `package-lock.json`, `src/ocr/{crop,image-ocr,pdf-ocr}.ts`). The policy was unchanged.

Kept from the fork:

- `lineCrop` keeps the German v6 oriented-quad crop for `rot` 0 next to upstream's new 180° crop.
- `pageRotation` on OCR lines (image and PDF), now also `180`: `OcrPageLines.pageRotation` is `90 | 180 | 270`, `restoreOcrPageOrientation()` and `imageOcrItemsToBlocks()` accept a half turn, and `ocrLinesInPdfSpace()` mirrors line centres through the page centre (new cases in `tests/zero1-ocr-pdf-space.test.ts`).
- The fork README; the inherited `plugins/kordoc` snapshot reads v4.25.40 (`tests/release-metadata.test.ts` follows it).

Measured on this merge (Node 26.12.0, macOS arm64). These runs also verify the v4.25.31 merge underneath, whose own record lists them as not run:

- The v4.25.31 merge alone: `npm run typecheck` and `npm run build` pass; `npm test` 5,595 tests, 1 failure (the plugin snapshot version expectation).
- This merge: `npm run typecheck` and `npm run build` pass; `npm test` 5,697 tests, 5,670 pass, 0 fail, 26 skipped, 1 todo (hayro#1810).
- Public ODL 200-document benchmark against the app's current `dist` (`714c3463`, v4.25.24 base): overall 0.96504 → 0.96504, one document better (`01030000000055` 0.9834 → 0.9838), none worse.
- German official PDFs (current files; the tax PDF hash is still the republished `e50a520a…`): identical Markdown and identical cells in all 33 tables.
- Zero1 Office's OCR bridge: five image-only scans and 14 text-layer PDFs identical; the 8% keystone German page changes only heading marks in Markdown (word recall 0.947 → 0.944, line-centre error 0.14 → 0.17 pt median). Upside-down photos (Korean and English engines): detected as `pageRotation: 180`, text identical to the upright photo, text-layer line centres within 0.00 pt. The German v6 engine does not detect upside-down pages (upstream's half-turn probe lives in `engine.ts` only).

Not run: the pinned-hash German smoke (original tax PDF unavailable), the Korean regression corpus (`bench/corpus` absent), and the Python/Java SDK contract tests.

### After the v4.25.40 merge (2026-12-03)

- The German v6 engine now runs upstream's upside-down probe for image input (`flipProbe`), so German photos report `pageRotation: 180` too.
- `dewarp` is kept when a page is turned, with its knots in the raster before the turn. Upstream drops it there; the fork's `ocrLinesInPdfSpace()` undoes the turn first and then the row warp, so it needs the knots.
- The v4.25.31 merge removed `@xmldom/xmldom` with upstream's XML reader, but the fork's source-side Office gold still uses it on purpose (independent of the parser). It is back as a dev dependency. The earlier runs passed only because Node found the package in the main checkout's `node_modules` above the worktree.

### German smoke re-pinned (2026-12-03, scoring baseline change)

The Ministry of Finance republished the August 2026 tax PDF and its XLSX at the same URLs on 2026-10-15 (PDF `1bbaae93…` → `e50a520a…`, XLSX `36dd814e…` → `a60a65b1…`). The originals are not in the Internet Archive, so the pinned gate could not run. With the user's approval the gate now pins the republished files:

- `bench/build-bmf-gold.mjs` and `bench/build-bmf-front-gold.mjs` take the new hashes; their row ranges follow the republished workbook, checked against the PDF text layer (Poppler), not the parser: page 1 body rows 6–48 and total row 50 (46×7 printed), pages 4–11 rows 44–82 with footnotes at 83–84 (they had moved up one row and were being read as a table row). `bench/office-pdf-gold.json` and `bench/bmf-front-gold.json` are regenerated from the workbook.
- `bench/zero1-german-smoke.mjs`: new PDF hash; the page-7 table is 37 rows; the corporation-tax row is found by its label because page 7 now opens with that data row. The pinned values are the same as before.
- `tests/bmf-gold-fixture.test.ts` and `tests/bmf-front-gold.test.ts` follow the new gold; `bench/german-native-docling.py` and `bench/pdf-grid-trace.mjs` take the new hash.
- Result: current main (`3dc0eb6f`) and the v4.25.5 build (`105e1f53`) both pass (front pages 714 aligned values, pages 4–11 2,318 aligned values).
- Not changed: the 20-document Office/PDF development gate (`bench/office-pdf-manifest.json`, `bench/office-pdf-baseline.json`, `bench/office-cell-provenance-baseline.json`, `bench/bmf-gold-baseline.json`). It still pins the original BMF files and may only be re-recorded on its approved parser commit; its other 18 inputs are not on this machine.

## 2026-12-20 · Kordoc v4.25.106

Merged upstream 4fa0bdc063dcab81f6b89b64b63e6024be677e45 over fc087af7. The fork retains German recognition, PDF-space coordinates, cell provenance and presentation ordering. The split PDF modules carry the fork's table changes. The presentation reader observes the shared document cut budget.

OpenDataLoader 7af1d8f4d0c09f51ea1a5c6ba5f66e993286d109, unchanged evaluator and ground truth, 200 PDFs, no missing predictions. [Per-document scores](benchmarks/zero1-v4.25.106.csv) include reading order, tables and heading hierarchy. Auto OCR overall moved from 0.965041 to 0.965507. Explicit OCR off moved from 0.939171 to 0.939549. The old harness passed undefined when OCR was off, so the explicit off comparison used the same updated harness for both builds.

The two hash-pinned German smoke inputs passed. Type checking and the distribution build passed. The focused HWP/HWPX, PDF grid/clip, OCR, presentation and spreadsheet suite reported 721 passed, one skipped. Private Korean corpus verification remains outstanding.

## 2026-12-20 · Kordoc v4.26.1

Merged upstream 22eec3a534a7ce7d73910760f5bff7452643c037 over e2f2ae66. Retained raw XLS/XLSX cell provenance alongside superscript and subscript markup and kept the deterministic ODT range check. The upstream DOCX, presentation, HWP and PDF changes are included.

The public 200-document evaluator (OpenDataLoader 7af1d8f4d0c09f51ea1a5c6ba5f66e993286d109) returned the same totals with automatic OCR (0.965507) and explicit OCR off (0.939549) as the prior build. See [document-level comparison](benchmarks/zero1-v4.26.1.csv). German smoke passed. The private Korean corpus was unavailable.

## 2026-12-22 · Kordoc v4.26.5

Merged upstream f8258ef26 (v4.26.5) over af40b53e. Raw XLS/XLSX cell provenance and uncached-formula marks now sit beside upstream's HYPERLINK links in `src/xls/cell.ts` and `src/xlsx/parser.ts`; German recognition and the fork identity are unchanged. Upstream 4.26.4 turns `reflowPages` on by default for HWP and HWPX, and 4.26.5 escapes a trailing `\` and entity-like text such as `&lt;` in Markdown. `hono` moved to 4.13.28 (GHSA-fchq-xxfc-3c5m).

OpenDataLoader (7af1d8f4d0c09f51ea1a5c6ba5f66e993286d109, unchanged evaluator, 200 PDFs, none missing): with OCR off all 200 outputs are byte-identical to v4.26.1, so the score stays 0.939549. With automatic OCR the score is 0.965507 and no document changed, so no new score file is stored. German smoke, type check, build and `npm audit --omit dev` passed. Of 8,968 tests, 20 time-limit tests failed and one was cancelled while the machine was heavily loaded; each passed when rerun with less load or with the suite's own CI limits. The private Korean corpus was unavailable.

## 2026-12-23 · Kordoc v4.26.9

Merged upstream 918bb1468 (v4.26.9) over 54faacd3, taking 4.26.6 to 4.26.9 together. The fork's `ocrLanguage` and upstream's experimental `ocrWatermark` are both accepted; the recognized-line rotation the fork records stays beside upstream's watermark row ordering. Upstream now stores page-break joins as a linked list in `src/pdf/line-wrap.ts`, so `mapPageBreakText` cleans each part of that list; the fork's page-margin and link-label rules still decide the joins. Symlink tests keep the fork's `symlinkOrSkip` helper.

Behaviour that changes for users: text watermarks in PDFs (for example 대외비) come out as the first paragraph of their page instead of inside tables and sentences. The "OCR applied" notice is no longer shown when OCR changed no page.

OpenDataLoader (7af1d8f4d0c09f51ea1a5c6ba5f66e993286d109, unchanged evaluator, 200 PDFs, none missing): all 200 outputs are byte-identical to v4.26.5, both with OCR off (0.939549) and with automatic OCR (0.965507). The 29 HWP, HWPX and Office fixtures in `tests` also convert identically. German smoke, type check, build and `npm audit --omit dev` passed; 10,068 tests passed, none failed. The private Korean corpus was unavailable.

## 2026-12-30 · Kordoc v4.26.30

Merged upstream fe941f9e2 (v4.26.30) over c5d7e49db, taking 4.26.10 to 4.26.30 together (463 upstream commits, 22 conflicted files). Upstream moved code the fork had changed, so the fork's rules were re-applied at the new homes:

- `src/pdf/header-footer.ts` now holds `removeHeaderFooterBlocks`; the fork's printed-page-counter and form-label rules (`pageShape`, `isFormLabel`, `hasPrintedPageCounter`) moved there from `block-detect.ts`.
- `src/ocr/raster-ocr.ts` now holds `builtinOcrConfig` and `readUpright`. `ocrLanguage` still selects a non-default configuration, the handwriting re-read stays Korean-only, and `readUpright` reports the quarter or half turn it applied (`pageRotation`) so `pdf-ocr.ts` and `image-ocr.ts` can put it on `ocrLines` and restore block boxes to the source orientation. A page that was unwarped before turning keeps those knots; a page upstream unwarps only after turning carries no `dewarp` (its knots are in the turned raster, which `ocrLinesInPdfSpace` does not model).
- `src/ocr/engine.ts` is upstream's worker-pool engine plus the generation-6 dispatch and the dictionary embedded in the rec model. `OcrTuning.recBatch` is gone upstream; the German engine passes 1, its old default, and still batches same-width lines on DirectML.
- `src/pdf/line-wrap.ts`: a list continued on the next page follows upstream's `markContinuedList`, and the fork still recurses into nested children.
- XLS/XLSX: upstream's hidden-text detection and the fork's cell provenance and uncached-formula warning run side by side.

Tests changed for fork behaviour: `tests/release-metadata.test.ts` compares the plugin snapshots with the upstream version (4.26.30), not the fork version; the new Rovo case in `tests/setup-release.test.ts` uses the bundled-setup layout like the case above it; the timeout case in `tests/ocr-inv-flow.test.ts` lets page 1 read one line, because the fork reports an empty full-page OCR as `OCR_FAILED`; three `@src` quotes in `bench/ocr-proofs` follow the fork's `sliceBox` and `imageOcrItemsToBlocks`.

The fork README was kept as is and `README-UPSTREAM.md` was not refreshed. `rust/hayro-pdf` stays on hayro 078e44a6 and now also patches `hayro-font` from `vendor/` (upstream's port of LaurenzV/hayro#1810).

Type check and build passed; 12,801 tests passed, none failed, 165 skipped. `bench:office-cells`, `bench:heading-holdout`, `bench:pptx-holdout` and the German smoke were not run: their corpora are not in this checkout. OpenDataLoader and the private Korean corpus were not run either.
