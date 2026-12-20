import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { Chess } from 'chess.js'
import BoardEditor from './BoardEditor'
import MoveStage from './MoveStage'
import { recognizeBoardImage, warmUpRecognizer } from '../lib/boardRecognizer'
import { START_PLACEMENT, placementToPieces, composeFen, validatePosition } from '../lib/fenUtils'

const CATEGORIES = [
  { id: 'opening',  label: 'Opening',  icon: '♟' },
  { id: 'tactics',  label: 'Tactics',  icon: '⚔' },
  { id: 'endgame',  label: 'Endgame',  icon: '♔' },
]

function fenToMap(fen) {
  try {
    const g = new Chess(fen.trim())
    const map = {}
    g.board().forEach((row) =>
      row.forEach((sq) => { if (sq) map[sq.square] = { type: sq.type, color: sq.color } })
    )
    return { map, game: g, ok: true }
  } catch {
    return { map: {}, game: null, ok: false }
  }
}

function diffToMove(beforeMap, afterMap, beforeGame) {
  if (!beforeGame) return null
  for (const m of beforeGame.moves({ verbose: true })) {
    const sim = new Chess(beforeGame.fen())
    sim.move({ from: m.from, to: m.to, promotion: m.promotion ?? 'q' })
    const simMap = {}
    sim.board().forEach((row) =>
      row.forEach((sq) => { if (sq) simMap[sq.square] = { type: sq.type, color: sq.color } })
    )
    const allSq = new Set([...Object.keys(simMap), ...Object.keys(afterMap)])
    let match = true
    for (const sq of allSq) {
      const s = simMap[sq]; const a = afterMap[sq]
      if (!s && !a) continue
      if (!s || !a || s.type !== a.type || s.color !== a.color) { match = false; break }
    }
    if (match) return { from: m.from, to: m.to, uci: m.from + m.to + (m.promotion ?? ''), san: m.san }
  }
  return null
}

function validate(category, fenBefore, fenAfter) {
  const errors = {}
  if (!category) errors.category = 'Please select a category.'

  const before = fenBefore.trim()
  const after  = fenAfter.trim()

  if (!before) {
    errors.fenBefore = 'Paste the starting position FEN here.'
  } else if (!fenToMap(before).ok) {
    errors.fenBefore = 'Invalid FEN — check and try again.'
  }

  if (!after) {
    errors.fenAfter = 'Paste the FEN after the best move is played.'
  } else if (!fenToMap(after).ok) {
    errors.fenAfter = 'Invalid FEN — check and try again.'
  }

  if (!errors.fenBefore && !errors.fenAfter) {
    const { map: bMap, game: bGame } = fenToMap(before)
    const { map: aMap }              = fenToMap(after)
    if (!diffToMove(bMap, aMap, bGame)) {
      errors.fenAfter = "Couldn't detect a single legal move between these two positions. Make sure they're exactly one move apart."
    }
  }

  return errors
}

// ─────────────────────────────────────────────────────────────────────────────
// Classic form: paste the two FENs by hand (kept as a fallback)

function ManualForm({ onAdd, onClose, onBack }) {
  const [category,  setCategory]  = useState('')
  const [fenBefore, setFenBefore] = useState('')
  const [fenAfter,  setFenAfter]  = useState('')
  const [label,     setLabel]     = useState('')   // optional
  const [pgn,       setPgn]       = useState('')   // optional
  const [errors,    setErrors]    = useState({})
  const [touched,   setTouched]   = useState({})
  const [derived,   setDerived]   = useState(null)

  const touch = (f) => setTouched((t) => ({ ...t, [f]: true }))

  // Auto-derive move whenever both FENs change
  useEffect(() => {
    const before = fenBefore.trim(); const after = fenAfter.trim()
    if (!before || !after) { setDerived(null); return }
    const { map: bMap, game: bGame, ok: okB } = fenToMap(before)
    const { map: aMap, ok: okA }              = fenToMap(after)
    if (!okB || !okA) { setDerived(null); return }
    setDerived(diffToMove(bMap, aMap, bGame))
  }, [fenBefore, fenAfter])

  // Live validation on touched fields
  useEffect(() => {
    if (Object.keys(touched).length === 0) return
    const errs = validate(category, fenBefore, fenAfter)
    const filtered = {}
    Object.keys(touched).forEach((k) => { if (errs[k]) filtered[k] = errs[k] })
    setErrors(filtered)
  }, [category, fenBefore, fenAfter, touched])

  const handleSubmit = (e) => {
    e.preventDefault()
    setTouched({ category: true, fenBefore: true, fenAfter: true })
    const errs = validate(category, fenBefore, fenAfter)
    if (Object.keys(errs).length > 0) { setErrors(errs); return }

    const { map: bMap, game: bGame } = fenToMap(fenBefore.trim())
    const { map: aMap }              = fenToMap(fenAfter.trim())
    const diff = diffToMove(bMap, aMap, bGame)

    onAdd({
      category,
      fen:         fenBefore.trim(),
      bestMove:    diff.uci,
      bestMoveFen: fenAfter.trim(),
      label:       label.trim() || undefined,
      pgn:         pgn.trim()   || undefined,
    })
  }

  const hasError = (f) => touched[f] && errors[f]

  return (
    <>
      <div className="wz-manual-bar">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onBack}>← Use a screenshot instead</button>
      </div>
      <form className="modal-form" onSubmit={handleSubmit} noValidate>

          {/* Category */}
          <div className="form-group">
            <label className="form-label">Category</label>
            <div className="cat-pills">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`cat-pill cat-pill--${c.id}${category === c.id ? ' cat-pill--active' : ''}`}
                  onClick={() => { setCategory(c.id); touch('category') }}
                >
                  {c.icon} {c.label}
                </button>
              ))}
            </div>
            {hasError('category') && <p className="form-error">{errors.category}</p>}
          </div>

          {/* Optional label */}
          <div className="form-group">
            <label className="form-label" htmlFor="card-label">
              Name / Label
              <span className="form-optional-badge">optional</span>
            </label>
            <input
              id="card-label"
              type="text"
              className="form-input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Alapin Exchange Variation"
              maxLength={80}
              autoComplete="off"
            />
            <p className="form-hint">
              A short name shown above the board — helps you remember the idea.
            </p>
          </div>

          {/* FEN Before */}
          <div className="form-group">
            <label className="form-label" htmlFor="fen-before">
              Starting Position FEN
              <span className="form-step-badge">Step 1</span>
            </label>
            <textarea
              id="fen-before"
              className={`form-input form-textarea${hasError('fenBefore') ? ' form-input--error' : ''}`}
              value={fenBefore}
              onChange={(e) => setFenBefore(e.target.value)}
              onBlur={() => touch('fenBefore')}
              placeholder="Paste FEN here…"
              rows={2}
              spellCheck={false}
              autoComplete="off"
            />
            {hasError('fenBefore')
              ? <p className="form-error">{errors.fenBefore}</p>
              : <p className="form-hint">
                  In Lichess: pause at the puzzle → <strong>Share &amp; export → Copy FEN</strong>
                </p>
            }
          </div>

          {/* FEN After */}
          <div className="form-group">
            <label className="form-label" htmlFor="fen-after">
              FEN After Best Move
              <span className="form-step-badge">Step 2</span>
            </label>
            <textarea
              id="fen-after"
              className={`form-input form-textarea${hasError('fenAfter') ? ' form-input--error' : ''}`}
              value={fenAfter}
              onChange={(e) => setFenAfter(e.target.value)}
              onBlur={() => touch('fenAfter')}
              placeholder="Play the best move on Lichess, then paste the new FEN…"
              rows={2}
              spellCheck={false}
              autoComplete="off"
            />
            {hasError('fenAfter')
              ? <p className="form-error">{errors.fenAfter}</p>
              : <p className="form-hint">
                  Play the correct move on the board, then copy that updated FEN the same way.
                </p>
            }
          </div>

          {/* Optional PGN */}
          <div className="form-group">
            <label className="form-label" htmlFor="card-pgn">
              Full Game PGN
              <span className="form-optional-badge">optional</span>
            </label>
            <textarea
              id="card-pgn"
              className="form-input form-textarea"
              value={pgn}
              onChange={(e) => setPgn(e.target.value)}
              placeholder={'[Event "?"]\n[White "?"]\n[Black "?"]\n\n1.e4 e5 2.Nf3 …'}
              rows={4}
              spellCheck={false}
              autoComplete="off"
            />
            <p className="form-hint">
              Paste the full game PGN — players can step through it after solving the card.
              In Lichess: <strong>Share &amp; export → Copy PGN</strong>
            </p>
          </div>

          {/* Move preview */}
          {derived && !errors.fenAfter && (
            <div className="move-preview">
              <span className="move-preview-check">✅</span>
              <span className="move-preview-label">Move detected:</span>
              <span className="move-preview-san">{derived.san}</span>
              <span className="move-preview-uci">({derived.uci})</span>
            </div>
          )}

          {/* Actions */}
          <div className="modal-actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn--primary">Save Flashcard</button>
          </div>
        </form>
    </>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Screenshot wizard: upload → check position → play best move → create

const STEPS = ['Screenshot', 'Position', 'Best move']
const STEP_OF = { source: 0, scanning: 0, edit: 1, move: 2 }

function DetailsFields({ category, setCategory, label, setLabel, pgn, setPgn, error }) {
  return (
    <div className="wz-details">
      <div className="form-group">
        <label className="form-label">Category</label>
        <div className="cat-pills">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`cat-pill cat-pill--${c.id}${category === c.id ? ' cat-pill--active' : ''}`}
              onClick={() => setCategory(c.id)}
            >
              {c.icon} {c.label}
            </button>
          ))}
        </div>
        {error && <p className="form-error">{error}</p>}
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="wz-label">
          Name / Label <span className="form-optional-badge">optional</span>
        </label>
        <input
          id="wz-label"
          type="text"
          className="form-input"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="e.g. Alapin Exchange Variation"
          maxLength={80}
          autoComplete="off"
        />
      </div>

      <details className="wz-pgn">
        <summary>Add full game PGN <span className="form-optional-badge">optional</span></summary>
        <textarea
          className="form-input form-textarea"
          value={pgn}
          onChange={(e) => setPgn(e.target.value)}
          placeholder={'[Event "?"]\n\n1.e4 e5 2.Nf3 …'}
          rows={4}
          spellCheck={false}
          aria-label="Full game PGN"
        />
      </details>
    </div>
  )
}

function AddFlashcard({ onAdd, onClose }) {
  const [stage,       setStage]       = useState('source')   // source | scanning | edit | move | manual
  const [pieces,      setPieces]      = useState({})
  const [turn,        setTurn]        = useState('w')
  const [castlingOff, setCastlingOff] = useState({})
  const [flipped,     setFlipped]     = useState(false)
  const [imageUrl,    setImageUrl]    = useState(null)
  const [notice,      setNotice]      = useState(null)
  const [scanError,   setScanError]   = useState('')
  const [dragging,    setDragging]    = useState(false)
  const [played,      setPlayed]      = useState(null)
  const [category,    setCategory]    = useState('')
  const [label,       setLabel]       = useState('')
  const [pgn,         setPgn]         = useState('')
  const [catError,    setCatError]    = useState('')

  const overlayRef = useRef(null)
  const fileRef    = useRef(null)
  const scanId     = useRef(0)
  const urlRef     = useRef(null)

  const fenBefore = useMemo(() => composeFen(pieces, turn, castlingOff), [pieces, turn, castlingOff])
  const problems  = useMemo(() => validatePosition(pieces, turn, castlingOff), [pieces, turn, castlingOff])

  // Leaving mid-wizard would throw away the user's work → ask first.
  const requestClose = useCallback(() => {
    if ((stage === 'edit' || stage === 'move') && !window.confirm('Discard this flashcard?')) return
    onClose()
  }, [stage, onClose])

  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') requestClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [requestClose])

  // Free the preview image + ignore any scan still running when we unmount.
  useEffect(() => () => {
    scanId.current++
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
  }, [])

  // ── Scanning ──────────────────────────────────────────────────────────────
  const scanFile = useCallback(async (file) => {
    if (!file) return
    if (!file.type?.startsWith('image/')) {
      setScanError('That file is not an image. Choose a PNG, JPG or WebP screenshot.')
      return
    }
    const id = ++scanId.current
    setScanError('')
    setStage('scanning')
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    const url = URL.createObjectURL(file)
    urlRef.current = url
    setImageUrl(url)

    try {
      const res = await recognizeBoardImage(file)
      if (id !== scanId.current) return
      const parsed = res && placementToPieces(res.placement)
      if (!parsed) {
        setStage('source'); setImageUrl(null)
        setScanError("Couldn't find a chessboard in that image. Try cropping closer to the board — or set the position up by hand.")
        return
      }
      const blackBottom = res.orientation === 'black'
      setPieces(parsed)
      setTurn(blackBottom ? 'b' : 'w')
      setFlipped(blackBottom)
      setCastlingOff({})
      setPlayed(null)
      setNotice(res.reliable
        ? { kind: 'ok', text: blackBottom
              ? "Board read. The screenshot is from Black's side, so Black is set to move — change it if that's wrong."
              : 'Board read. Compare it with your screenshot, fix anything that is off, and set whose move it is.' }
        : { kind: 'warn', text: 'Low confidence — this image or piece set is unusual. Check every square against your screenshot below.' })
      setStage('edit')
    } catch {
      if (id !== scanId.current) return
      setStage('source'); setImageUrl(null)
      setScanError("Couldn't load the image reader (are you offline?). You can still set up the board by hand.")
    }
  }, [])

  // Ctrl/⌘+V anywhere while choosing or checking
  useEffect(() => {
    if (stage !== 'source' && stage !== 'edit') return
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (file) { e.preventDefault(); scanFile(file) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [stage, scanFile])

  const onDrop = (e) => {
    e.preventDefault(); setDragging(false)
    scanFile(e.dataTransfer?.files?.[0])
  }

  const startBlank = () => {
    scanId.current++
    setImageUrl(null); setScanError('')
    setPieces(placementToPieces(START_PLACEMENT)); setTurn('w'); setCastlingOff({}); setFlipped(false)
    setNotice(null); setPlayed(null)
    setStage('edit')
  }

  // ── Create ────────────────────────────────────────────────────────────────
  const handleCreate = () => {
    if (!played) return
    if (!category) { setCatError('Please select a category.'); return }
    onAdd({
      category,
      fen:         fenBefore,
      bestMove:    played.uci,
      bestMoveFen: played.fenAfter,
      label:       label.trim() || undefined,
      pgn:         pgn.trim()   || undefined,
    })
  }

  const handleOverlayClick = (e) => { if (e.target === overlayRef.current) requestClose() }
  const wizard = stage !== 'manual'

  return (
    <div
      className="modal-overlay"
      ref={overlayRef}
      onClick={handleOverlayClick}
      role="dialog"
      aria-modal="true"
      aria-label="Add new flashcard"
    >
      <div className={`modal${wizard ? ' modal--wizard' : ''}`}>
        <div className="modal-header">
          <h2 className="modal-title">
            <span className="modal-title-icon">➕</span>
            Add New Flashcard
          </h2>
          <button className="modal-close" onClick={requestClose} aria-label="Close">✕</button>
        </div>

        {stage === 'manual' && (
          <ManualForm onAdd={onAdd} onClose={onClose} onBack={() => setStage('source')} />
        )}

        {wizard && (
          <div className="wz">
            <ol className="wz-steps" aria-label="Progress">
              {STEPS.map((s, i) => (
                <li
                  key={s}
                  className={`wz-step${i === STEP_OF[stage] ? ' wz-step--on' : ''}${i < STEP_OF[stage] ? ' wz-step--done' : ''}`}
                  aria-current={i === STEP_OF[stage] ? 'step' : undefined}
                >
                  <span className="wz-step-n">{i < STEP_OF[stage] ? '✓' : i + 1}</span>{s}
                </li>
              ))}
            </ol>

            {/* 1 · upload */}
            {stage === 'source' && (
              <div className="wz-body">
                <div
                  className={`scan-drop${dragging ? ' scan-drop--over' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  onPointerEnter={warmUpRecognizer}
                >
                  <div className="scan-drop-icon" aria-hidden="true">♞</div>
                  <p className="scan-drop-title">Drop a board screenshot here</p>
                  <p className="scan-drop-sub">or press <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>V</kbd> to paste one</p>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onFocus={warmUpRecognizer}
                    onClick={() => { warmUpRecognizer(); fileRef.current?.click() }}
                  >
                    Choose image
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; scanFile(f) }}
                    data-testid="scan-input"
                  />
                </div>
                {scanError && <p className="form-error" role="alert">{scanError}</p>}
                <p className="form-hint">
                  Works best with screenshots from Lichess, chess.com and book diagrams.
                  Everything is read on your device — the image is never uploaded.
                  Photos of physical boards aren't supported.
                </p>
                <div className="wz-alt">
                  <button type="button" className="wz-link" onClick={startBlank}>Set up a position by hand</button>
                  <button type="button" className="wz-link" onClick={() => setStage('manual')}>Paste two FENs instead</button>
                </div>
              </div>
            )}

            {/* reading */}
            {stage === 'scanning' && (
              <div className="wz-body wz-scanning" role="status" aria-live="polite">
                {imageUrl && <img className="wz-scanning-img" src={imageUrl} alt="" />}
                <div className="wz-spinner" aria-hidden="true" />
                <p>Reading the board…</p>
                <p className="form-hint">The first scan downloads the reader (a few MB), later ones are instant.</p>
              </div>
            )}

            {/* 2 · check position */}
            {stage === 'edit' && (
              <>
                <div className="wz-body">
                  <h3 className="wz-h">Check the position</h3>
                  <BoardEditor
                    imageUrl={imageUrl}
                    notice={notice}
                    pieces={pieces} setPieces={setPieces}
                    turn={turn} setTurn={setTurn}
                    castlingOff={castlingOff} setCastlingOff={setCastlingOff}
                    flipped={flipped} setFlipped={setFlipped}
                    onChangeImage={() => setStage('source')}
                  />
                </div>
                <div className="modal-actions wz-actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setStage('source')}>Back</button>
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={problems.length > 0}
                    onClick={() => { setPlayed(null); setStage('move') }}
                  >
                    Next: play the best move
                  </button>
                </div>
              </>
            )}

            {/* 3 · best move + details */}
            {stage === 'move' && (
              <>
                <div className="wz-body">
                  <h3 className="wz-h">Play the best move</h3>
                  <MoveStage fenBefore={fenBefore} played={played} onMove={(m) => { setPlayed(m); setCatError('') }} />
                  <DetailsFields
                    category={category} setCategory={(c) => { setCategory(c); setCatError('') }}
                    label={label} setLabel={setLabel}
                    pgn={pgn} setPgn={setPgn}
                    error={catError}
                  />
                </div>
                <div className="modal-actions wz-actions">
                  <button type="button" className="btn btn--ghost" onClick={() => { setPlayed(null); setStage('edit') }}>Back</button>
                  <button type="button" className="btn btn--primary" disabled={!played} onClick={handleCreate}>
                    Create flashcard
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default AddFlashcard
