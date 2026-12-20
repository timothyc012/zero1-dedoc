# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Zero1 fork

- 채점 기준 변경 (scoring baseline change): `bench:german-smoke` re-pinned to the Ministry of Finance tax PDF and XLSX republished on 2026-10-15 (the original files are no longer published or archived). BMF gold was rebuilt from the republished workbook with the existing builders; only the workbook row ranges moved (page 1 body 6–48 and total 50; pages 4–11 end at row 82, footnotes at 83–84). The smoke's page-7 table is 37 rows and its corporation-tax row is found by label. Values in all pinned rows are unchanged. Both the v4.25.5 build (`105e1f53`) and current main pass the re-pinned gate. The 20-document Office/PDF development gate (`bench/office-pdf-manifest.json` and its baselines) still pins the original BMF files.
- German OCR (v6 engine) now detects upside-down photos (image input, `flipProbe`) like the Korean/English engine and reports `pageRotation: 180`; on four German photos text matches the upright photo and text-layer line centres are within 0.00 pt. When a page is turned (`pageRotation`), `dewarp` is now kept, with knots in the raster before the turn, so `ocrLinesInPdfSpace()` also undoes row flattening on turned photos (keystone + upside-down German page: line-centre error 8.21 → 0.29 pt median). `@xmldom/xmldom` 0.9.12 is back as a dev dependency for the source-side Office gold (`bench/lib/office-pdf-gold.mjs`), which must not use the parser's XML reader; without it a fresh `npm ci` failed two test files.
- Merged upstream Kordoc v4.25.24 → v4.25.31 (2026-11-28) and v4.25.31 → v4.25.40 (2026-12-03): HWP 5.x body/cell-line patch with Myers alignment, charts and SmartArt as tables and lists, embedded Excel in HWP/HWPX, DOCX comments and endnotes, XLS/XLSX memos, shape text and links, PPTX links, then (4.25.32–4.25.40) large-angle photo straightening for image OCR, `KORDOC_ORT_PROVIDERS`, `kordoc serve`, PDF cell line joins and nested one-cell boxes, form-field recognition for circled-number labels, redact of split numbers, HWP patch fixes and dependency security updates. The fork's German v6 crop keeps its oriented-quad path next to upstream's new 180° line crop.
- German OCR (`ocrLanguage: "de"`, v6 engine) now returns `ocrLineCandidates` and `ocrChars` (character boxes only on boxes within 2° of level), and reads form checkboxes with its own rule: the v6 detector reads a box inside a line box as a space, leaves it outside to the left, or boxes a check mark alone, so the engine looks for box frames (`checkboxFrames`) left of and inside each level line and inserts ☑/□ before a word head. Two synthetic German forms: 19 of 19 boxes and their checked state. 20 other scans and dense tables unchanged. Upstream's touching-line split was not ported: on a table with 23 px line pitch and 30 px glyphs the German engine already reads 0.978 of the cell words (Korean engine 0.733).
- Merged upstream Kordoc v4.25.5 → v4.25.24 (73 commits: OCR `ocrChars`, perspective dewarp, checkbox reading, split touching multi-line boxes, per-mille; PDF nested-table continuation, cell boxes, cross-page cell word joins, merged header-cell tables, page-border frames, statute word-joining dictionaries; HWPX tracked deletions and print settings; footnote patching). `ocrLinesInPdfSpace()` now also undoes the row dewarp (`dewarp`), so text layers on flattened photo pages stay in place.
- Merged upstream Kordoc v4.25.0 → v4.25.5 (25 commits: `ocrLineCandidates`, `pageImages`, OcrProvider figure-region OCR and table-cell figures, handwriting rec v1.2.0, `fill -o x.hwp` writing HWP 5, parse-worker async reads, `--layout` guard, opt-in redact person/address model). `ocrLanguage` validation and the German v6 handwriting-fallback rule are kept on top of upstream's new OCR options.
- Merged upstream Kordoc v4.24.63 → v4.25.0 (128 commits: hayro wasm PDF text-layer engine replacing pdf.js, HWP 5.0 save, PDF layout measuring for report generation, image normalisation for LLM APIs, Hancom automation hardening). The fork's PDF caption-gap table split, German v6 OCR path and `ocrLinesInPdfSpace()` page frames are carried onto the hayro parser.
- Merged upstream Kordoc v4.24.38 → v4.24.63 (165 commits: OCR `pageRotation`, Rust xml-flat reader, gVisor sandbox, QR codes, HTML cell links). Restored OCR block geometry to the original page orientation after quarter-turn recognition on PDF and image inputs, and fixed the PDF-space line mapping to use box edges.
- Carried upstream's page-orientation detection to the German v6 engine: pages whose detected boxes are mostly tall are probed at 0°/90°/270° and uprighted when rotation reads clearly better, the same contract as `OcrEngine` (`pageRotation`, caller re-runs the rotated raster).
- Carried upstream's ruled-row splitting and two-line box re-read to the German v6 engine: `rowRules` now split oriented boxes at table row boundaries (`sliceBoxY` cuts each quad at the rule instead of re-reading the whole line), and a box taller than the page median that reads below 0.9 is re-read as two halves at the center blank row — adopted only when both halves read clearly better.

- Merged upstream Kordoc v4.16.1 → v4.24.38 into the fork (full merge, upstream history kept). The fork's German OCR path (`ocrLanguage`) and line output are carried onto the upstream engine.
- Added opt-in `ocrLines` for PDF parsing. Built-in OCR now returns each recognized line with text, a PDF-point box in unrotated page space (the same coordinates as PDFKit pages, including `/Rotate` pages), its angle after undoing deskew, and confidence, so a viewer can overlay a text layer on scanned pages. Only pages whose OCR text entered the result are included; default output is unchanged.
- Added bounded German CTC prefix decoding, adjusted oriented crop expansion, and added a CPU thread budget. Fixed-corpus CER/WER improve modestly; additional 30-form and WSL results are in `docs/benchmarks/german-ocr-efficiency.md`. Parser routing and English/Korean decoder defaults remain unchanged.

- Reconnected the guarded numeric label/value side-band merge to the page-block output path. German BMF pages 6, 7, 10, and 11 now retain their reconstructed 10-column tables in the built package; the public ODL200 score is unchanged.
- Adopted the upstream v4.16.3 image-path confinement fix with Unicode image-name support.
- Adopted upstream script-tag support for superscript/subscript and PDF two-column author affiliations.
- Fixed DOCX inline OMML equations so they stay in their original position relative to surrounding runs.

## [4.26.1] - 2026-12-20

### Added

- XLSX·XLS 칸 글의 위·아래첨자를 `<sup>`·`<sub>` 로 낸다(XLSX 는 공유 문자열·인라인 글 run 의 vertAlign, XLS 는 공유 문자열 서식 run 이 가리키는 글꼴의 첨자 값). 다른 형식처럼 `scriptTags` 기본 켬, `false` 면 평문. 통계표 각주 표지가 "고용률1)" 에서 "고용률<sup>1)</sup>" 로 바뀐다(코퍼스 XLSX 58건 중 8건·XLS 15건 중 1건, 태그를 걷으면 글 동일, formats 게이트 재현율 모두 1) (#400·#401, @billy-baek)
- DOCX 체크 상자 글머리표(☐·☑·☒, Wingdings 의 ☑·☒)는 상자 글자를 항목 글 앞에 남긴다: "- ☐ 할 일" (#409, @billy-baek)

### Changed

- DOCX 의 채우지 않은 콘텐츠 컨트롤 안내문(showingPlcHdr, "텍스트를 입력하려면 여기를 클릭하세요." 등)과 ODT 채울 자리 표지(text:placeholder) 글을 기본으로 뺀다. HWPX·HWP5 미기입 누름틀과 같이 `includeFieldPlaceholders` 로 종전처럼 낸다. DOCX 는 머리글·바닥글("[여기에 입력]")도 같고, 표지가 켜져 있어도 글이 그 컨트롤의 안내문(글로서리 문서)과 다르면 적은 글로 보고 남긴다. 칸·행 단위 컨트롤은 칸·행을 남기고 글만 뺀다(안내문 칸은 빈 칸, 뒤 칸이 앞 열로 당겨지지 않음) (#402·#403, @billy-baek)
- DOCX 표 칸 안 그림을 문서 끝 대신 그 칸 글에 `![image](이름)` 줄로 둔다(HWPX·HWP·ODT 칸과 같은 꼴). 코퍼스 DOCX 88건 중 11건에서 그림이 제 칸으로 옮겨졌고 그림 참조·글은 같으며, 그림 참조 차례가 document.xml 의 그림 차례와 맞는다(전에는 7개 문서 중 3개가 어긋남) (#411, @billy-baek)
- 순차 일괄 변환(`--chart-images`)이 차트 조판 워커를 문서마다 새로 띄우지 않고 다시 쓰고, HWP5 는 차트가 없는 쪽의 레이어 조회를 건너뛴다. 차트 문서 HWPX 62건 3.01 → 1.83초, HWP 63건 3.06 → 1.63초(중앙값), 출력 파일 바이트 동일. `chartImages` 를 켠 코퍼스 HWP·HWPX 4,165건 출력 해시 동일 (#406, @LimePencil)
- 래스터 미리보기(`render --format png`, MCP `render_document`)를 한컴 PDF 에 맞춘다: 맥 한컴오피스 앱 안 글꼴 폴더와 `KORDOC_FONT_DIRS` 를 fontconfig 로 찾고, 글 폭 맞춤을 그 글의 글꼴 폭표로 나누며, 진하게는 글자 크기 × 0.025 테두리로, 한컴돋움·한컴바탕은 제 글꼴을 먼저, 쪽 번호는 "쪽 번호" 스타일이 없으면 함초롬돋움 10pt "- 1 -". 줄·쪽 나눔은 같고, SVG 는 쪽 번호 글과 한컴돋움·한컴바탕 font-family 만 바뀐다(코퍼스 렌더 표본 208건 중 47건). fontconfig 설정은 사용자 캐시 폴더(`kordoc/raster-fonts`, 0700)에 내용 해시 이름으로 쓰고, 쓸 수 없으면 이 프로세스만 쓰는 새 임시 폴더에 둔다(공유 임시 폴더 고정 이름을 쓰지 않음) (#405)

### Fixed

- 번들러(esbuild·Bun `--compile`)로 묶으면 HWP5 를 읽을 때 `Cannot find package 'cfb'` 가 나던 것. cfb 를 정적 import 로 읽는다(`npm pack` 목록·의존성 그대로) (#404, @oikkoikk)
- PDF 괘선 없는 번호 목록 위에 두 열 머리글 한 줄("ID" · "Description")이 있으면 번호 넷이 먼저 나오고 설명이 한 문단으로 합쳐지던 것. 왼쪽 머리글 왼끝이 번호 열에, 오른쪽 머리글 왼끝이 번호마다 같은 줄 설명 왼끝에 맞고 줄 간격 두 배 안이면 머리글 줄도 번호 열로 읽는다. 어긋나면 두 단 문서일 수 있어 종전대로 가른다(코퍼스 PDF 1,911건 출력·PDF 게이트 값 동일) (#407, @lawcroach-afk)
- DOCX 글자가 공백뿐인 글머리표 수준의 문단(목록 항목에 딸린 둘째 문단)에 "- " 가 붙어 새 항목처럼 보이던 것. 그림 글머리표는 표지를 남긴다 (#408, @billy-baek)
- PPTX·PPT 3단 이상 글머리가 2단으로 눌리고, 글머리 없는 문단 뒤 같은 수준 항목이 첫 항목의 하위로 들어가던 것. 바로 위 수준 항목의 하위 목록으로 둔다(코퍼스 PPTX 27건 중 2건, 글 동일) (#410, @billy-baek)
- 시험: ODT 차트 계열 상한·DOCX 안내문 2만 개 시험의 절대 시간 상한을 `budget()` 으로(CI Node 20 에서 흔들림), 병렬 일괄 정리 시험은 변환 작업 프로세스 수만 확인한다(tsx 캐시가 빈 첫 실행에서 esbuild 서비스 프로세스까지 포함하던 것)

## [4.26.0] - 2026-12-20

### Changed

- PDF 글층 엔진 hayro 를 upstream main 078e44a6(0.10.0 뒤)으로 올렸다. kordoc 이 따로 고쳐 쓰는 hayro-syntax 패치 다섯 묶음은 upstream 에 아직 없어 새 판 위에 다시 적용했다. 내용 스트림 사이 짝 없는 `)` `]` `}`, `stream` 뒤 공백, 사전이 아닌 /Annots 항목에서 멈추지 않고 끝까지 읽는다. 한컴 PDF 가 `/URI (…))` 처럼 괄호를 하나 더 써서 못 읽던 링크를 이제 읽는다(코퍼스 PDF 1,911건 중 6건 변화, 나머지 출력 동일, PDF 게이트 값 동일)

### Fixed

- HWP 변경 추적 문서는 ViewText 줄 캐시로 쪽을 계산한다(issue5169 1 → 6쪽, 156757920 1 → 12쪽, 시장구조조사 1 → 315쪽, 항공교통관제사 보고서 5 → 204쪽, 모두 한컴 PDF 와 같음)
- HWP 5.0.2.5 미만 문단 번호의 시작 번호는 1수준에만 쓴다(HWPX 변환본도 같음). HWP → HWPX 변환에서 PrintInfo 의 머리말·꼬리말 자동 인쇄·재단선·철끈 구멍 값을 옮긴다
- HWP3 괘선 0x3032 는 ┈, 0x305E 는 ━ 로 낸다(표시값이 확인된 두 코드만, 채점 정규화는 그대로)
- HWP·HWPX 쪽 계산: 칸 그림이 캐시 높이 밖으로 나가는 표, 앞 표 바닥에 붙은 앵커의 뒤 표, 칸 폭을 다 쓰는 중첩 표, 본문 바닥 아래에서 시작하는 표, 여러 행 병합 칸이 높이를 정한 행의 가름, 쪽 넘김 꼬리 줄 간격, 본문 높이를 넘는 합성 캐시, 구역 끝 그림, 앞 개체 줄과 겹쳐 저장된 빈 문단을 바로잡았다. rhwp 새 표본 279쌍의 한컴 PDF 쪽 수 일치가 기본 parse 223 → 239, `reflowPages` 246 → 259, 렌더 250 → 255 로 늘었다
- 남은 쪽 약점: issue5782 parse 11 → 12쪽(같은 문서의 한컴 2022 PDF 12쪽), 교육과정 지도 렌더 416 → 415쪽·parse 414 → 415쪽(PDF 415), 86712 HWP 66 → 65쪽·HWPX 65 → 64쪽, 80168 HWPX 155 → 156쪽(PDF 156), 56345 렌더 20 → 21쪽(PDF 21), 18295985 "1. 위반행위가 둘 이상인 경우" 14 → 15쪽(PDF 15)
- xmlVersion 1.3 미만 HWPX(HWP 에서 바꾼 사본)는 hp:case 여백 값을 옛 표기로 읽고 저장 줄을 다시 짠다. KoPub 대체 글꼴은 저장 줄 없이 다시 짜는 KoPub 문단이 있을 때만 쓴다(넓게 걸면 한컴 PDF 짝 15문서 중 11개는 줄 시작이 가까워지지만 KoPub 이 실린 PDF 2개가 어긋나, 인쇄 PC 에 따라 갈리는 것은 문서만으로 가를 수 없다)
- 문서 끝 빈 구역(글·개체·바탕쪽 없음)은 렌더처럼 쪽 수에 넣지 않는다
- 여러 행 칸이 저장 크기(sz)를 넘을 때의 흐름 행 높이 상한은 옛 HWP 형식(5.1 미만) 저장본에만 건다(5.1·HWPX 는 한컴이 끝 행을 키운다, PDF 3건 확인)
- 결과: 4.25.106 대비 쪽 정보가 바뀐 문서를 모두 한컴 PDF 와 대조해 좋아짐 80·같음 64·나빠짐 0(섞임 5: 쪽 수는 PDF 에 맞았으나 블록 1개 어긋남 3, parse 는 가까워졌으나 reflow 가 1쪽 멀어짐 2). Markdown·blocks 글 변화는 괘선 두 코드뿐이다

### Bench

- `bench/score.mjs --only=hwp` 가 HWP5 쌍 짝을 고를 때 전체 실행과 같이 암호 HWPX·OLE2 HWPX 를 뺀다. 전체 실행의 채점·정답·제외 모수는 그대로다(부분 실행만 156776047 을 배포용 암호 HWPX 와 짝지어 FAIL 이던 것)
- 개발 의존성 @rhwp/core 잠금 0.9.2

## [4.16.1-zero1.1] - 2026-09-29 (source preview)

- Forked Kordoc v4.16.1 as Zero1 Dedoc, preserving its history, license, public API, and third-party notices. Added distinct `zero1-dedoc` package, CLI, and MCP identities that can coexist with Kordoc.
- Fixed German PDF table extraction when coarse full-width text clips competed with a complete ruled grid. The BMF tax report now preserves its first 47×7 table and the following two overviews as separate tables.
- Fixed sparse numbered form titles being removed as repeated page headers; the five `Formular F.701.01`–`F.705.01` titles survive the full document parse.
- Added a hash-pinned German smoke gate. The public English-heavy 200-document benchmark has identical per-document scores to the upstream base (no OCR, overall 0.93705). The private Korean corpus gate and multilingual scanned-document OCR remain unverified.
- No npm package has been published for this preview.


## Older releases

- [4.25.51-4.25.106](CHANGELOG-4.25.51-4.25.106.md)
- [4.25.0-4.25.50](CHANGELOG-4.25.0-4.25.50.md)
- [4.24.0-4.24.83](CHANGELOG-4.24.0-4.24.83.md)
- [4.21.0-4.23.1](CHANGELOG-4.21.0-4.23.1.md)
- [4.15.0-4.20.0](CHANGELOG-4.15.0-4.20.0.md)
- [4.3.1-4.14.4](CHANGELOG-4.3.1-4.14.4.md)
- [4.0.0-4.3.0](CHANGELOG-4.0.0-4.3.0.md)
- [3.6.0-3.18.1](CHANGELOG-3.6.0-3.18.1.md)
- [0.1.0-3.5.4](CHANGELOG-0.1.0-3.5.4.md)
