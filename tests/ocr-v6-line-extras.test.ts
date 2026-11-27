import { test } from "node:test"
import assert from "node:assert/strict"
import { GermanOcrEngine } from "../src/ocr/engine-v6.js"
import { DEFAULT_OCR_TUNING, type OcrItem } from "../src/ocr/engine.js"

// (Zero1 포크) 독일어 v6 엔진의 ocrLineCandidates·ocrChars — engine.ts 와 같은 계약:
// 끄면 줄에 candidates·chars 가 없고, 켜면 상자 하나를 읽어 그대로 낸 줄에 붙는다. 글자 상자는 거의 수평인 상자에만.
// 가짜 rec 는 어떤 crop 이든 시점 6개 확률표를 낸다: "A" (B 가 2등) · blank · "B" · blank · blank · blank

const W = 400, H = 120
const page = () => new Uint8Array(W * H * 4).fill(255)
type Q = [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }]

function fakeEngine(boxes: Array<{ x: number; y: number; w: number; h: number; quad?: Q }>) {
  const dict = ["A", "B", "C", "D", "E"], C = dict.length + 2, T = 6
  // 클래스: 0 blank, 1 A, 2 B, ... 마지막 공백
  const peaks: Array<[number, number, number?, number?]> = [[1, 0.8, 2, 0.15], [0, 0.95], [2, 0.9], [0, 0.95], [0, 0.95], [0, 0.95]]
  class Tensor { constructor(public type: string, public data: Float32Array, public dims: number[]) {} }
  return Object.assign(Object.create(GermanOcrEngine.prototype), {
    sameWidthRecBatch: 1, dict, ort: { Tensor },
    detect: async () => boxes,
    rec: {
      provider: "cpu", inputNames: ["in"], outputNames: ["out"],
      run: async (feeds: { in: InstanceType<typeof Tensor> }) => {
        const n = feeds.in.dims[0]
        const probs = new Float32Array(n * T * C)
        for (let i = 0; i < n; i++) for (let t = 0; t < T; t++) {
          const [c1, p1, c2, p2] = peaks[t], rest = 1 - p1 - (p2 ?? 0)
          for (let c = 0; c < C; c++) probs[(i * T + t) * C + c] = rest / (C - (c2 === undefined ? 1 : 2))
          probs[(i * T + t) * C + c1] = p1
          if (c2 !== undefined) probs[(i * T + t) * C + c2] = p2!
        }
        return { out: { data: probs, dims: [n, T, C] } }
      },
    },
  })
}

const level = { x: 20, y: 30, w: 240, h: 40 }
const tilted = { x: 20, y: 30, w: 240, h: 60,
  quad: [{ x: 20, y: 30 }, { x: 260, y: 51 }, { x: 258, y: 91 }, { x: 18, y: 70 }] as Q } // 약 5°

async function read(boxes: Array<{ x: number; y: number; w: number; h: number; quad?: Q }>, extra: { lineCandidates?: number; chars?: number }): Promise<OcrItem[]> {
  return fakeEngine(boxes).recognizePage(page(), W, H, { droppedLowConf: 0 }, { ...DEFAULT_OCR_TUNING, orientPage: false, ...extra })
}

test("v6 — 옵션을 끄면 줄에 candidates·chars 가 없다(출력 불변)", async () => {
  const [it] = await read([level], {})
  assert.equal(it.text, "AB")
  assert.equal(it.candidates, undefined)
  assert.equal(it.chars, undefined)
})

test("v6 — ocrLineCandidates: 읽기 후보를 확률 내림차순으로, 1등은 줄 글", async () => {
  const [it] = await read([level], { lineCandidates: 3 })
  assert.ok(it.candidates && it.candidates.length >= 2)
  assert.equal(it.candidates![0].text, "AB")
  assert.equal(it.candidates![1].text, "BB")
  assert.ok(it.candidates![0].probability > it.candidates![1].probability)
})

test("v6 — ocrChars: 글자마다 신뢰도·대안, 상자는 줄 상자 안에서 왼→오른", async () => {
  const [it] = await read([level], { chars: 2 })
  assert.deepEqual(it.chars!.map(c => c.text), ["A", "B"])
  const [a, b] = it.chars!
  assert.ok(Math.abs(a.confidence - 0.8) < 1e-6)
  assert.equal(a.alternatives?.[0].text, "B")
  assert.equal(a.box.x, level.x)
  assert.equal(b.box.x + b.box.w, level.x + level.w)
  assert.equal(a.box.x + a.box.w, b.box.x)
  assert.deepEqual([a.box.y, a.box.h], [level.y, level.h])
})

test("v6 — ocrChars: 많이 기운 상자에는 글자 상자를 달지 않는다(후보는 단다)", async () => {
  const [it] = await read([tilted], { chars: 0, lineCandidates: 2 })
  assert.equal(it.chars, undefined)
  assert.equal(it.candidates![0].text, "AB")
})

// 서식 체크 칸 — 가짜 rec 가 칸(X 표시)을 "√", 뒤 글을 "AB" 로 읽는다. engine.ts 와 같은 glyph-restore 판정으로 "☑AB" 가 된다
function checkboxEngine(box: { x: number; y: number; w: number; h: number }) {
  const dict = ["√", "A", "B"], C = dict.length + 2, T = 6
  const seq = [1, 0, 2, 3, 0, 0] // √ · blank · A · B · blank · blank
  class Tensor { constructor(public type: string, public data: Float32Array, public dims: number[]) {} }
  return Object.assign(Object.create(GermanOcrEngine.prototype), {
    sameWidthRecBatch: 1, dict, ort: { Tensor },
    detect: async () => [box],
    rec: {
      provider: "cpu", inputNames: ["in"], outputNames: ["out"],
      run: async (feeds: { in: InstanceType<typeof Tensor> }) => {
        const n = feeds.in.dims[0], probs = new Float32Array(n * T * C)
        for (let i = 0; i < n; i++) for (let t = 0; t < T; t++) {
          for (let c = 0; c < C; c++) probs[(i * T + t) * C + c] = 0.02
          probs[(i * T + t) * C + seq[t]] = 1 - 0.02 * (C - 1)
        }
        return { out: { data: probs, dims: [n, T, C] } }
      },
    },
  })
}

function formPage(box: { x: number; y: number }) {
  const rgba = page()
  const ink = (x: number, y: number) => { const o = ((box.y + y) * W + box.x + x) * 4; rgba[o] = rgba[o + 1] = rgba[o + 2] = 0 }
  // 칸 30px (x 4..34, y 5..35), 변 3px, 안에 X
  for (let y = 5; y <= 35; y++) for (let x = 4; x <= 34; x++) {
    const edge = x <= 6 || x >= 32 || y <= 7 || y >= 33
    const cross = Math.abs((x - 4) - (y - 5)) <= 1 || Math.abs((x - 4) + (y - 5) - 30) <= 1
    if (edge || (cross && x > 9 && x < 29 && y > 10 && y < 30)) ink(x, y)
  }
  // 글자 자리 잉크 (A·B)
  for (const x0 of [95, 140]) for (let y = 10; y <= 32; y++) for (let x = x0; x <= x0 + 22; x += 3) ink(x, y)
  return rgba
}

test("v6 — 서식 체크 칸: 표시가 있는 칸을 ☑ 로", async () => {
  const box = { x: 20, y: 30, w: 240, h: 40 }
  const [it] = await checkboxEngine(box).recognizePage(formPage(box), W, H, { droppedLowConf: 0 }, { ...DEFAULT_OCR_TUNING, orientPage: false })
  assert.equal(it.text, "☑AB")
})

test("v6 — 서식 체크 칸: postprocess 를 끄면 읽은 글 그대로", async () => {
  const box = { x: 20, y: 30, w: 240, h: 40 }
  const [it] = await checkboxEngine(box).recognizePage(formPage(box), W, H, { droppedLowConf: 0 }, { ...DEFAULT_OCR_TUNING, orientPage: false, postprocess: false })
  assert.equal(it.text, "√AB")
})
