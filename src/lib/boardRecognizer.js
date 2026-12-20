// Screenshot → board position, fully in the browser (no upload).
// Uses @scoriiu/fenshot (MIT) + onnxruntime-web. Everything heavy — the
// library, the 1.3 MB model and the ~15 MB WASM runtime — is loaded with
// dynamic imports, so people who never scan an image never download it.

let loading = null

function load() {
  if (!loading) {
    loading = (async () => {
      const [fenshot, model, ortMjs, ortWasm] = await Promise.all([
        import('@scoriiu/fenshot'),
        import('@scoriiu/fenshot/model/chess-tiles-v2.onnx?url'),
        import('onnxruntime-web/ort-wasm-simd-threaded.mjs?url'),
        import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
      ])
      const recognizer = fenshot.createRecognizer({
        modelUrl: model.default,
        wasmPaths: { mjs: ortMjs.default, wasm: ortWasm.default },
      })
      return { fenshot, recognizer }
    })().catch((err) => {
      loading = null          // allow a retry after a network failure
      throw err
    })
  }
  return loading
}

/** Start downloading the model early (e.g. when the Add dialog opens). */
export function warmUpRecognizer() {
  load().then(({ recognizer }) => recognizer.warmUp()).catch(() => {})
}

/**
 * @param {File|Blob} file  an image
 * @returns {Promise<null | {
 *   placement: string,          // piece placement, white-at-bottom normalised
 *   orientation: 'white'|'black', // whose side the screenshot was taken from
 *   reliable: boolean,          // false → show a "double-check" warning
 * }>}  null when no board was found
 */
export async function recognizeBoardImage(file) {
  const { fenshot, recognizer } = await load()
  const result = await recognizer.recognize(file)
  if (!result) return null
  const { placement, orientation } = fenshot.resolveOrientation(result.placement)
  return {
    placement,
    orientation,
    reliable: Boolean(result.reliable && result.plausible),
  }
}
