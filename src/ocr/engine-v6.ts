/**
 * (Zero1 포크) 독일어 PP-OCRv6 엔진 — `ocrLanguage: "de"` 가 고른 모델 셋(OcrModelSelection.generation 6).
 *
 * upstream 의 엔진(engine.ts)과 따로 둔다 — upstream 을 다시 가져올 때 engine.ts 와 부딪히지 않게. 공개 면은 engine.ts 의
 * OcrEngine 과 같은 recognizePage·destroy 다(pdf-ocr·image-ocr 가 그대로 부른다).
 *
 *  - det: PP-OCRv6 medium(RapidOCR 변환본), mean/std 0.5, 긴 변 1760, 상자 문턱 0.5·unclip 1.4, 최소 면적 기울어진
 *         사각형(oriented-box.ts)
 *  - rec: 기울어진 사각형을 아핀으로 펴 crop(crop.ts quadCrop), 글자 사전은 rec ONNX 메타데이터(onnx-character-dict.ts),
 *         CTC prefix beam(prefix-beam.ts)
 *  - 한 번 읽는다. 여러 배율 줄 합치기는 송장의 이름·주소를 한 상자로 합쳤다. upstream 후처리(글머리·기호 복원·리더 점·
 *    행 괘선 가르기)는 한국어 공문서용이라 쓰지 않는다
 *  - 실행: GPU(DirectML·CUDA) 우선 + 실패 시 CPU(execution.ts), CPU 스레드 예산(cpu-threads.ts)
 *
 * 근거: docs/benchmarks 의 독일어 OCR 고정 코퍼스(포크 커밋 8e458815·0d8346e8·988fcb4e). 2026-11-02 upstream v4.24.38 위에서
 * 같은 v6 모델을 upstream 경로(ocrDet·ocrRec 로컬 파일)로 돌리면 감열지 영수증 품목 줄을 0/6 읽어 이 경로를 남겼다
 */

import { readFile } from "fs/promises"
import { availableParallelism } from "node:os"
import { OPTIONAL_DEP_INSTALL_HINT } from "../utils.js"
import { lineCrop, sliceBoxY, splitBoxAtCellRules, splitBoxAtRowRules, REC_HEIGHT, type Box } from "./crop.js"
import { ctcDecode, DEFAULT_OCR_TUNING, joinChars, lineChars, midBlankRow, valleyRow, type CharScore, type OcrItem, type OcrPageStats, type OcrTuning } from "./engine.js"
import { ctcCandidates } from "./ctc-beam.js"
import type { OcrLineCandidate } from "../types.js"
import { createOcrSessions, ocrDevice, ocrGpuDeviceId, ocrSameWidthRecBatch, type OcrSession } from "./execution.js"
import { ocrCpuThreads } from "./cpu-threads.js"
import { ocrSourcePath, type OcrModelSelection } from "./models.js"
import { readOnnxCharacterDict } from "./onnx-character-dict.js"
import { orientedComponentBoxes } from "./oriented-box.js"
import { ctcPrefixBeamDecode } from "./prefix-beam.js"
import { checkboxFrames, grayCrop, inkStats } from "./line-split.js"
import { disableOrtTelemetry } from "./runtime-env.js"

const DET_MIN_SIZE = 3
const DET_MAX_BOXES = 3000
const REC_MIN_WIDTH = 320
/** 배치 패딩 상한 — engine.ts 와 같은 값 */
const REC_BATCH_MAX_PIXELS = 48 * 16000
/** v6 검출 설정 — 독일어 코퍼스 실측 (포크 8e458815) */
const V6_DET = { detLongSide: 1760, detBoxThresh: 0.5, detUnclip: 1.4 } as const
/** 눕혀 찍은 쪽 판정 — engine.ts 와 같은 문턱. 검출 상자 대부분이 세로로 길면 몇 개를 돌려 읽어 본다 */
const TALL_RATIO = 1.5
const ORIENT_MIN_BOXES = 20
const ORIENT_TALL_SHARE = 0.6
const ORIENT_SAMPLE = 12
const ORIENT_MIN_CONF = 0.7
const ORIENT_GAIN = 0.1
/** 거꾸로 판정 — 가로로 긴(폭이 높이의 이 배수 이상) 상자가 이만큼 이상일 때만 본다 (engine.ts 와 같은 값) */
const FLIP_MIN_BOXES = 4
const FLIP_WIDE_RATIO = 2

/** 두 줄을 덮은 상자 갈라 다시 읽기 — engine.ts TALL_LINE_RATIO·TALL_LINE_SCORE 와 같은 값 */
const SPLIT_LINE_RATIO = 1.1
const SPLIT_LINE_SCORE = 0.9

type SharpFactory = (
  input: Uint8Array | Buffer,
  options?: { raw?: { width: number; height: number; channels: number } },
) => { resize(w: number, h: number, opts?: { fit?: string }): { removeAlpha(): { raw(): { toBuffer(): Promise<Buffer> } } } }

type CellRule = { x1: number; y1: number; y2: number; thicknessPx: number }

export class GermanOcrEngine {
  private constructor(
    private det: OcrSession,
    private rec: OcrSession,
    private dict: string[],
    private ort: typeof import("onnxruntime-node"),
    private sharp: SharpFactory,
    private sameWidthRecBatch: number,
  ) {}

  static async create(models: OcrModelSelection): Promise<GermanOcrEngine> {
    disableOrtTelemetry()
    const device = ocrDevice(process.env.ZERO1_OCR_DEVICE)
    const deviceId = ocrGpuDeviceId(process.env.ZERO1_OCR_GPU_DEVICE_ID)
    const [ortMod, sharpModRaw] = await Promise.all([
      tryImport<typeof import("onnxruntime-node")>("onnxruntime-node", () => import("onnxruntime-node")),
      tryImport<{ default?: SharpFactory } & SharpFactory>("sharp", () => import("sharp") as unknown as Promise<{ default?: SharpFactory } & SharpFactory>),
    ])
    const sharpAny = sharpModRaw as { default?: SharpFactory } | SharpFactory
    const sharpMod: SharpFactory = typeof sharpAny === "function" ? sharpAny : (sharpAny.default ?? (sharpAny as unknown as SharpFactory))

    const threads = ocrCpuThreads(6, availableParallelism(), process.env.ZERO1_OCR_THREADS)
    const sessionOpts: import("onnxruntime-node").InferenceSession.SessionOptions = {
      graphOptimizationLevel: "all",
      executionProviders: ["cpu"],
      logSeverityLevel: 3, // paddle2onnx 변환 잔여물 W 로그 폭주 억제
      ...(threads !== undefined ? { intraOpNumThreads: threads, interOpNumThreads: 1 } : {}),
    }
    const recPath = ocrSourcePath(models.rec)
    const dict = "embedded" in models.dict
      ? readOnnxCharacterDict(await readFile(recPath))
      : (await import("./models.js")).parseCharacterDict(await readFile(ocrSourcePath(models.dict), "utf-8"))
    if (dict.length === 0) throw new Error("OCR 사전 파싱 실패 — 모델 캐시를 삭제 후 재다운로드하세요")
    const [det, rec] = await createOcrSessions(ortMod, [ocrSourcePath(models.det), recPath], sessionOpts, device, deviceId)
    return new GermanOcrEngine(det, rec, dict, ortMod, sharpMod, ocrSameWidthRecBatch(6, process.env.ZERO1_OCR_REC_BATCH))
  }

  /** 고른 실행 장치 (모델마다 CPU 대체 포함) */
  get executionProviders(): readonly string[] { return [this.det.provider, this.rec.provider] }

  async destroy(): Promise<void> {
    for (const s of [this.det, this.rec]) {
      const rel = (s as unknown as { release?: () => Promise<void> }).release
      if (typeof rel === "function") {
        try { await rel.call(s) } catch { /* ignore */ }
      }
    }
  }

  /**
   * 쪽 RGBA → 글줄 (입력 픽셀 좌표, 위→아래·왼→오른). engine.ts OcrEngine.recognizePage 와 같은 꼴 — 행 괘선(rowRules)은
   * 기울어진 상자도 그 변을 따라 가른다(sliceBoxY). signal 은 단계 사이 협력 취소(돌고 있는 sharp·ONNX 호출은 끝까지 기다린다)
   */
  async recognizePage(
    rgba: Uint8Array,
    width: number,
    height: number,
    stats?: OcrPageStats,
    tuning: Readonly<OcrTuning> = DEFAULT_OCR_TUNING,
    cellRules: CellRule[] = [],
    rowRules: Array<{ x1: number; x2: number; y1: number; thicknessPx: number }> = [],
    signal?: AbortSignal,
  ): Promise<OcrItem[]> {
    signal?.throwIfAborted()
    if (width < DET_MIN_SIZE || height < DET_MIN_SIZE) return []
    const t = { ...tuning, ...V6_DET }
    const detected = await this.detect(rgba, width, height, t, stats, signal)
    // 가로 표를 90° 눕혀 찍은 쪽 — 독일어 통계·양식 문서도 눕힐 수 있다. upstream 엔진(engine.ts)과 같은 판정:
    // 키 큰 상자 몇 개를 그대로·90°·270° 로 읽어 보고, 돌린 쪽이 확실히 잘 읽히면 그 각만 적고 돌아간다.
    // 호출측(pdf-ocr·image-ocr)이 래스터를 돌려(rotateQuarter) 다시 부르고 블록 좌표는 원본으로 되돌린다.
    if (tuning.orientPage && stats && detected.length >= ORIENT_MIN_BOXES) {
      const tall = detected.filter(b => b.h >= b.w * TALL_RATIO)
      if (tall.length >= detected.length * ORIENT_TALL_SHARE) {
        const sample = [...tall].sort((a, b) => b.h - a.h).slice(0, ORIENT_SAMPLE)
        const rots = [0, 90, 270] as const
        const probe = await this.recognizeBoxes(rgba, width, sample.flatMap(box => rots.map(rot => ({ box, rot }))), t.recBatch, signal)
        const mean = (k: number) => sample.reduce((sum, _, i) => sum + (probe[i * rots.length + k]?.confidence ?? 0), 0) / sample.length
        const [m0, m90, m270] = rots.map((_, k) => mean(k))
        const best = Math.max(m90, m270)
        if (best >= ORIENT_MIN_CONF && best >= m0 + ORIENT_GAIN) {
          stats.pageRotation = m90 >= m270 ? 90 : 270
          return []
        }
      }
    }
    // 거꾸로 찍은 사진(이미지 입력, tuning.flipProbe) — engine.ts 와 같은 판정: 가로로 긴 상자 몇 개를 그대로·180° 로 읽어
    // 뒤집은 쪽이 확실히 더 잘 읽히면 그 각을 적고 돌아간다. 호출측(image-ocr)이 래스터를 뒤집어 다시 부른다
    if (tuning.flipProbe && stats && detected.length >= FLIP_MIN_BOXES) {
      const wide = detected.filter(b => b.w >= b.h * FLIP_WIDE_RATIO)
      if (wide.length >= FLIP_MIN_BOXES) {
        const sample = [...wide].sort((a, b) => b.w - a.w).slice(0, ORIENT_SAMPLE)
        const probe = await this.recognizeBoxes(rgba, width, sample.flatMap(box => ([0, 180] as const).map(rot => ({ box, rot }))), t.recBatch, signal)
        const mean = (k: number) => sample.reduce((sum, _, i) => sum + (probe[i * 2 + k]?.confidence ?? 0), 0) / sample.length
        if (mean(1) >= ORIENT_MIN_CONF && mean(1) >= mean(0) + ORIENT_GAIN) {
          stats.pageRotation = 180
          return []
        }
      }
    }
    const rows = rowRules.length ? detected.flatMap(b => splitBoxAtRowRules(b, rowRules)) : detected
    const boxes = cellRules.length ? rows.flatMap(b => splitBoxAtCellRules(b, cellRules)) : rows
    const reads = await this.recognizeBoxes(rgba, width, boxes, t.recBatch, signal, tuning.lineCandidates, tuning.chars)
    const items: OcrItem[] = []
    const boxOf = new Map<OcrItem, Box>()
    const readOf = new Map<OcrItem, V6Read>()
    boxes.forEach((b, i) => {
      const r = reads[i]
      if (!r || !r.text.trim()) return
      if (r.confidence < t.textScore) { if (stats) stats.droppedLowConf++; return }
      const it = { text: r.text, x: b.x, y: b.y, w: b.w, h: b.h, confidence: r.confidence }
      items.push(it); boxOf.set(it, b); readOf.set(it, r)
    })
    // 두 줄을 한 상자로 잡았지만 문턱은 넘긴 줄 — engine.ts 와 같은 판정: 쪽 상자 높이 중앙값의 1.1배 넘고
    // 확신 0.9 안 되는 가로 상자만, 가운데 빈 행(골짜기)에서 갈라 다시 읽어 두 조각 모두 확실할 때만 바꾼다.
    // 한글 2자 요구는 라틴 후보로 넓혔다 — 독일어 두 줄 셀(관할청·지역인재 표)도 같은 식으로 합쳐 읽힌다.
    if (tuning.postprocess) {
      const hs = [...boxOf.values()].map(b => b.h).sort((x, y) => x - y)
      const medH = hs.length ? hs[hs.length >> 1] : 0
      const tall = items.filter(it => {
        const b = boxOf.get(it)
        return b && medH && b.h >= medH * SPLIT_LINE_RATIO && it.confidence < SPLIT_LINE_SCORE
          && b.w >= b.h * 3 && (it.text.match(/[\p{L}]/gu) ?? []).length >= 2
      })
      const halves: Array<{ it: OcrItem; top: Box; bottom: Box }> = []
      for (const it of tall) {
        const b = boxOf.get(it)!
        const gray = grayCrop(rgba, width, b)
        const cut = midBlankRow(gray, b.w, b.h, inkStats(gray)) ?? valleyRow(gray, b.w, b.h, inkStats(gray))
        if (cut) halves.push({ it, top: sliceBoxY(b, b.y, b.y + cut[0]), bottom: sliceBoxY(b, b.y + cut[1], b.y + b.h) })
      }
      const res = halves.length ? await this.recognizeBoxes(rgba, width, halves.flatMap(hv => [hv.top, hv.bottom]), t.recBatch, signal) : []
      halves.forEach((hv, k) => {
        const a = res[2 * k], c = res[2 * k + 1]
        const need = Math.max(hv.it.confidence + 0.1, 0.85)
        // 확신 못 한 조각은 그 자리를 다른 아이템이 반 넘게 덮을 때만 버린다 — 앞뒤 줄 글자 끝자락을 또 읽은 조각이다
        const covered = (bx: Box) => items.some(o => o !== hv.it
          && Math.max(0, Math.min(bx.x + bx.w, o.x + o.w) - Math.max(bx.x, o.x))
            * Math.max(0, Math.min(bx.y + bx.h, o.y + o.h) - Math.max(bx.y, o.y)) * 2 > bx.w * bx.h)
        const parts: OcrItem[] = []
        for (const [r, box] of [[a, hv.top], [c, hv.bottom]] as const) {
          if (r && r.confidence >= need && r.text.trim()) {
            const part = { text: r.text.trim(), x: box.x, y: box.y, w: box.w, h: box.h, confidence: r.confidence }
            parts.push(part); boxOf.set(part, box)
          } else if (!covered(box)) return
        }
        if (parts.length) items.splice(items.indexOf(hv.it), 1, ...parts)
      })
    }
    if (tuning.postprocess) formCheckboxes(rgba, width, height, items, boxOf, readOf)
    // 읽기 후보·글자별 점수(ocrLineCandidates·ocrChars) — engine.ts 와 같은 계약: 상자 하나를 읽어 그대로 낸 줄만(갈라 다시 읽은 줄은 없다).
    // 글자 상자는 CTC 시점을 줄 상자 가로축에 놓은 근사라, 거의 수평인 상자(ROW_CHARS_MAX_DEG 안)에만 단다
    for (const it of items) {
      const r = readOf.get(it), b = boxOf.get(it)
      if (!r || !b) continue
      if (r.candidates?.length) it.candidates = r.candidates
      if (r.charScores && r.steps && r.stepPx !== undefined && nearlyLevel(b)) {
        const list = lineChars(r.text, r.steps, r.charScores, b.x, r.stepPx, it)
        const fit = list && joinChars(list, it.text)
        if (fit) it.chars = fit
      }
    }
    items.sort((a, b) => (a.y - b.y) || (a.x - b.x))
    return items
  }

  private async detect(
    rgba: Uint8Array, width: number, height: number, tuning: Readonly<OcrTuning>, stats?: OcrPageStats, signal?: AbortSignal,
  ): Promise<Box[]> {
    const ratio = tuning.detLongSide / Math.max(width, height)
    const dw = Math.max(32, Math.round((width * ratio) / 32) * 32)
    const dh = Math.max(32, Math.round((height * ratio) / 32) * 32)
    const rgb = await this.sharp(rgba, { raw: { width, height, channels: 4 } }).resize(dw, dh, { fit: "fill" }).removeAlpha().raw().toBuffer()
    signal?.throwIfAborted()

    // HWC RGB → CHW BGR, (x/255 − 0.5)/0.5 (PP-OCRv6 det)
    const plane = dw * dh
    const input = new Float32Array(3 * plane)
    for (let i = 0; i < plane; i++) {
      input[i] = rgb[i * 3 + 2] / 127.5 - 1
      input[plane + i] = rgb[i * 3 + 1] / 127.5 - 1
      input[2 * plane + i] = rgb[i * 3] / 127.5 - 1
    }
    const out = await this.det.run({ [this.det.inputNames[0]]: new this.ort.Tensor("float32", input, [1, 3, dh, dw]) })
    signal?.throwIfAborted()
    const probMap = out[this.det.outputNames[0]].data as Float32Array

    const raw = orientedComponentBoxes(probMap, dw, dh, tuning.detThresh, tuning.detBoxThresh, tuning.detUnclip)
    if (stats) stats.truncatedBoxes = (stats.truncatedBoxes ?? 0) + Math.max(0, raw.length - DET_MAX_BOXES)
    const sx = width / dw, sy = height / dh
    return raw.slice(0, DET_MAX_BOXES).map(box => ({
      ...box, x: Math.floor(box.x * sx), y: Math.floor(box.y * sy), w: Math.ceil(box.w * sx), h: Math.ceil(box.h * sy),
      quad: box.quad!.map(p => ({ x: p.x * sx, y: p.y * sy })) as Box["quad"],
    }))
  }

  /** 상자마다 펴서 읽는다 — 폭 오름차순으로 묶어 배치(기본 1). DirectML 은 같은 폭끼리만 묶는다(ZERO1_OCR_REC_BATCH).
   *  작업은 {box, rot} — orientPage 판정은 같은 상자를 0·90·270 으로 넘긴다 */
  private async recognizeBoxes(
    rgba: Uint8Array, pageW: number, jobs: Array<Box | { box: Box; rot: 0 | 90 | 180 | 270 }>, batchSize: number, signal?: AbortSignal,
    nBest = 0, alternatives?: number,
  ): Promise<Array<V6Read | null>> {
    const crops = jobs.map(j => "rot" in j ? lineCrop(rgba, pageW, j.box, j.rot) : lineCrop(rgba, pageW, j, 0))
    const order = crops.map((_, i) => i).sort((a, b) => crops[a].w - crops[b].w)
    const results: Array<V6Read | null> = new Array(jobs.length).fill(null)
    for (let s = 0; s < order.length;) {
      signal?.throwIfAborted()
      // 앞 실행에서 CPU 로 바뀌었을 수 있다 — GPU 는 한 줄씩 채운 폭을 지키고, CPU 에선 묶지 않는다
      const sameWidthBatch = this.rec.provider === "dml" && batchSize === 1 && this.sameWidthRecBatch > 1
      const maxBatch = sameWidthBatch ? this.sameWidthRecBatch : Math.max(1, batchSize)
      let e = s + 1
      while (e < order.length && e - s < maxBatch
        && (!sameWidthBatch || Math.max(REC_MIN_WIDTH, crops[order[e]].w) === Math.max(REC_MIN_WIDTH, crops[order[s]].w))
        && (e - s + 1) * Math.max(REC_MIN_WIDTH, crops[order[e]].w) * REC_HEIGHT <= REC_BATCH_MAX_PIXELS) e++
      const idx = order.slice(s, e)
      const bw = Math.max(REC_MIN_WIDTH, crops[idx[idx.length - 1]].w)
      const chw = 3 * REC_HEIGHT * bw, p = REC_HEIGHT * bw
      const input = new Float32Array(idx.length * chw) // 채운 자리는 0 (공식 zero-pad)
      idx.forEach((ci, k) => {
        const c = crops[ci], base = k * chw
        for (let y = 0; y < REC_HEIGHT; y++) for (let x = 0; x < c.w; x++) {
          const src = (y * c.w + x) * 3, dst = base + y * bw + x
          input[dst] = c.rgb[src + 2] / 127.5 - 1
          input[dst + p] = c.rgb[src + 1] / 127.5 - 1
          input[dst + 2 * p] = c.rgb[src] / 127.5 - 1
        }
      })
      const out = await this.rec.run({ [this.rec.inputNames[0]]: new this.ort.Tensor("float32", input, [idx.length, 3, REC_HEIGHT, bw]) })
      signal?.throwIfAborted()
      const logits = out[this.rec.outputNames[0]]
      const [, T, C] = logits.dims as number[]
      if (C !== this.dict.length + 2) throw new Error("OCR recognizer/alphabet class mismatch")
      const data = logits.data as Float32Array
      idx.forEach((ci, k) => {
        const values = data.subarray(k * T * C, (k + 1) * T * C)
        const greedy = ctcDecode(values, T, C, this.dict, alternatives)
        const r = ctcPrefixBeamDecode(values, T, C, this.dict, greedy)
        if (!r) return
        const out: V6Read = { text: r.text, confidence: r.confidence }
        // 글자 점수는 greedy 정렬의 것 — beam 이 다른 글을 골랐으면 짝이 맞지 않아 싣지 않는다
        const job = jobs[ci]
        if (greedy && !("rot" in job)) {
          // greedy 정렬의 글·시점 — 글자 자리를 픽셀로 옮길 때(체크 칸). 글자 점수는 beam 과 글이 같을 때만 싣는다
          out.greedy = { text: greedy.text, steps: greedy.steps }
          if (greedy.text === r.text) { out.steps = greedy.steps; if (greedy.charScores) out.charScores = greedy.charScores }
          // CTC 시점 하나가 덮는 원본 픽셀 폭 — crop 은 높이 48 로 줄인 뒤 bw 까지 오른쪽을 채웠다
          out.stepPx = (bw / T) * (job.w / crops[ci].w)
        }
        if (nBest > 0) { const list = ctcCandidates(values, T, C, this.dict, nBest); if (list.length) out.candidates = list }
        results[ci] = out
      })
      s = e
    }
    return results
  }
}

/**
 * 서식 체크 칸 □·[ ] (독일어 서식). v6 검출기는 칸을 글 상자 안에 넣어 공백으로 읽거나(" ledig"·"Zahlungsweise:  Überweisung"),
 * 상자 밖 왼쪽에 두고 읽지 않는다. 줄 상자를 왼쪽으로 줄 높이 1.6배 넓힌 자리에서 칸 꼴(line-split checkboxFrames)을 찾아,
 * 칸 자리가 공백이거나 상자 밖이고 칸 뒤 세 변 길이 안에 낱말 머리(줄 처음·공백 뒤)의 글(글자·숫자)이 이어질 때만 그 글 앞에 ☑·□(또는 [√]·[])를 넣는다.
 * 칸 자리를 다른 글자가 덮었으면(글자 획이 칸 꼴을 이룸) 건드리지 않는다. 거의 수평인 상자만
 */
function formCheckboxes(rgba: Uint8Array, width: number, height: number, items: OcrItem[], boxOf: Map<OcrItem, Box>, readOf: Map<OcrItem, V6Read>) {
  markOnlyBoxes(rgba, width, height, items, boxOf)
  for (const it of items) {
    const b = boxOf.get(it), r = readOf.get(it)
    if (!b || !r || !nearlyLevel(b) || b.w < b.h) continue
    // 칸을 공백으로 읽은 줄은 beam 글("␣ledig")과 greedy 글("ledig")이 공백만큼 다르다 — 공백 뺀 글자 순서가 같으면 greedy 시점으로 자리를 잡는다
    const g = r.greedy
    const bare = (t: string) => t.replace(/\s+/gu, "")
    if (!g || r.stepPx === undefined || g.steps.length !== [...g.text].length || bare(g.text) !== bare(r.text)) continue
    const chars = [...g.text], stepPx = r.stepPx
    const cx = g.steps.map(t => b.x + (t + 0.5) * stepPx)
    const x0 = Math.max(0, b.x - Math.round(b.h * 1.6))
    // 넓힌 자리에 다른 줄 상자가 있으면 그 줄의 것 — 넓히지 않는다
    const left = items.some(o => o !== it && o.x < b.x && o.x + o.w > x0 && o.y < b.y + b.h && o.y + o.h > b.y) ? b.x : x0
    // 위아래도 줄 높이 0.25배 — 칸이 글자보다 커서 칸 변이 꼭 맞춘 줄 상자 밖으로 나간다("Lastschrift")
    const pad = Math.round(b.h * 0.25), top = Math.max(0, b.y - pad)
    const ext: Box = { x: left, y: top, w: b.x + b.w - left, h: Math.min(height, b.y + b.h + pad) - top }
    const gray = grayCrop(rgba, width, ext)
    const frames = checkboxFrames(gray, ext.w, ext.h, inkStats(gray))
    /** beam 글에서 낱말 머리인 공백 아닌 글자 순번 */
    const wordHeads = new Set<number>()
    { let k = 0, prev = " "; for (const c of r.text) { if (c.trim()) { if (!prev.trim()) wordHeads.add(k); k++ } prev = c } }
    const taken: Array<[number, number]> = []
    const inserts: Array<{ at: number; glyph: string }> = []
    for (const f of frames) {
      const s = f.x1 - f.x0, fx0 = ext.x + f.x0, fx1 = ext.x + f.x1
      if (s < b.h * 0.45 || s > b.h * 1.1 || Math.abs((f.y1 - f.y0) - s) > s * 0.25 || Math.abs(ext.y + (f.y0 + f.y1) / 2 - (b.y + b.h / 2)) > b.h * 0.25) continue
      if (taken.some(([a, c]) => a <= fx1 && fx0 <= c)) continue
      const own = chars.map((_, i) => i).filter(i => cx[i] >= fx0 - s * 0.2 && cx[i] <= fx1 + s * 0.2)
      if (own.some(i => chars[i].trim())) continue
      const next = chars.findIndex((c, i) => cx[i] > fx1 && c.trim())
      if (next < 0 || cx[next] > fx1 + s * 3 || !/^[\p{L}\p{N}]/u.test(chars[next])) continue
      // 낱말 머리에만 — beam 글에서 그 글자 앞이 줄 처음이거나 공백이어야 한다. 낱말 속 글자 획이 칸 꼴을 이룬 자리("de|s"·"abzure|chnen")를 막는다
      const ord = chars.slice(0, next).filter(c => c.trim()).length
      if (!wordHeads.has(ord)) continue
      taken.push([fx0, fx1])
      inserts.push({ at: ord, glyph: f.kind === "\u25a1" ? (f.checked ? "\u2611" : "\u25a1") : f.checked ? "[\u221a]" : "[]" })
    }
    if (!inserts.length) continue
    // 공백 아닌 글자 순번(at) 앞에 넣는다 — beam 글 기준
    const at = new Map(inserts.map(x => [x.at, x.glyph]))
    let out = "", k = 0
    for (const c of r.text) {
      const glyph = c.trim() ? at.get(k++) : undefined
      if (glyph) out = out.replace(/\s+$/u, "") + (out ? " " : "") + glyph + " "
      out += c
    }
    it.text = out.trim()
  }
}

/** 체크 표시·칸 글자 하나만 든 상자 — 검출기가 표시된 칸을 따로 잡은 것("✓") */
const MARK_ONLY = /^[\u2713\u2714\u221a\u2611\u2612\u2717\u00d7xX\u2610\u25a1]$/u

/**
 * 칸만 따로 잡은 상자 — 그 자리에 칸 꼴이 있고 같은 줄 오른쪽 세 변 길이 안에 글 상자가 이어지면, 표시 상자를 빼고 그 글 앞에
 * ☑·□(또는 [√]·[])를 붙인다. 칸 꼴이 없으면 글자 "x"·"×" 일 수 있어 그대로 둔다 (테스트용 export)
 */
export function markOnlyBoxes(rgba: Uint8Array, width: number, height: number, items: OcrItem[], boxOf: Map<OcrItem, Box>) {
  for (const it of [...items]) {
    const b = boxOf.get(it)
    if (!b || !MARK_ONLY.test(it.text.trim())) continue
    const pad = Math.round(b.h * 0.3), x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad)
    const h = Math.min(height, b.y + b.h + pad) - y
    // checkboxFrames 는 폭이 높이 이상인 줄 crop 을 받는다 — 좁은 표시 상자는 오른쪽으로 넓힌다
    const ext: Box = { x, y, w: Math.min(width, Math.max(b.x + b.w + pad, x + h)) - x, h }
    if (ext.w < ext.h) continue
    const gray = grayCrop(rgba, width, ext)
    const f = checkboxFrames(gray, ext.w, ext.h, inkStats(gray)).find(f => {
      const s = f.x1 - f.x0
      return s >= ext.h * 0.4 && Math.abs((f.y1 - f.y0) - s) <= s * 0.25
    })
    if (!f) continue
    const s = f.x1 - f.x0, fx1 = ext.x + f.x1, mid = ext.y + (f.y0 + f.y1) / 2
    const next = items.filter(o => o !== it && o.x >= fx1 - 2 && o.x <= fx1 + s * 3 && o.y < mid && o.y + o.h > mid && /^[\p{L}\p{N}]/u.test(o.text.trim()))
      .sort((p, q) => p.x - q.x)[0]
    if (!next) continue
    const glyph = f.kind === "\u25a1" ? (f.checked ? "\u2611" : "\u25a1") : f.checked ? "[\u221a]" : "[]"
    next.text = glyph + " " + next.text.trim()
    items.splice(items.indexOf(it), 1)
  }
}

/** 한 상자 읽기 — 후보·글자 점수는 요청했을 때만 */
interface V6Read {
  text: string
  confidence: number
  candidates?: OcrLineCandidate[]
  steps?: number[]
  stepPx?: number
  charScores?: CharScore[]
  /** greedy 정렬의 글·시점 (beam 과 공백만 다를 수 있다) */
  greedy?: { text: string; steps: number[] }
}

/** 글자 상자를 다는 상자 기울기 상한(°) — 그보다 기운 상자는 CTC 시점을 가로축에 놓으면 글자 자리가 어긋난다 */
const ROW_CHARS_MAX_DEG = 2

function nearlyLevel(b: Box): boolean {
  if (!b.quad) return true
  const [p0, p1] = b.quad
  return Math.abs((Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI) <= ROW_CHARS_MAX_DEG
}

async function tryImport<T>(name: string, loader: () => Promise<T>): Promise<T> {
  try {
    return await loader()
  } catch (e) {
    throw new Error(
      `내장 OCR 을 사용하려면 optional dependency '${name}' 이 필요합니다. ` +
        `\`npm install ${name}\` 후 다시 실행하세요.${OPTIONAL_DEP_INSTALL_HINT} 원인: ${(e as Error).message}`,
    )
  }
}
