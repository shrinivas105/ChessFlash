import { useState, useRef, useEffect, useMemo } from 'react'
import { Chessboard } from 'react-chessboard'
import {
  START_PLACEMENT, placementToPieces, composeFen, parseFenLoose,
  allowedCastling, validatePosition,
} from '../lib/fenUtils'

const GLYPH = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
}
const WHITE_SET = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP']
const BLACK_SET = ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP']
const NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' }
const pieceName = (code) => `${code[0] === 'w' ? 'White' : 'Black'} ${NAMES[code[1]]}`

export function useElementWidth(ref, max = 480) {
  const [w, setW] = useState(Math.min(max, 320))
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setW(Math.max(220, Math.min(max, Math.floor(el.clientWidth))))
    update()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, max])
  return w
}

export default function BoardEditor({
  imageUrl, notice,
  pieces, setPieces,
  turn, setTurn,
  castlingOff, setCastlingOff,
  flipped, setFlipped,
  onChangeImage,
}) {
  const [tool, setTool] = useState(null)          // null | piece code | 'erase'
  const [fenDraft, setFenDraft] = useState(null)  // text being typed, null = mirror the board
  const [fenError, setFenError] = useState('')
  const [showShot, setShowShot] = useState(true)
  const wrapRef = useRef(null)
  const boardWidth = useElementWidth(wrapRef)

  const fen = useMemo(() => composeFen(pieces, turn, castlingOff), [pieces, turn, castlingOff])
  const problems = useMemo(() => validatePosition(pieces, turn, castlingOff), [pieces, turn, castlingOff])
  const allowed = allowedCastling(pieces)

  // ── Board interactions ────────────────────────────────────────────────────
  const onSquareClick = (sq) => {
    if (!tool) return
    setPieces((prev) => {
      const next = { ...prev }
      if (tool === 'erase' || prev[sq] === tool) delete next[sq]
      else next[sq] = tool
      return next
    })
  }
  const onPieceDrop = (from, to) => {
    if (from === to) return false
    setPieces((prev) => {
      const next = { ...prev }
      next[to] = prev[from]
      delete next[from]
      return next
    })
    return true
  }
  const onPieceDropOffBoard = (from) => setPieces((prev) => {
    const next = { ...prev }; delete next[from]; return next
  })
  const onSquareRightClick = (sq) => setPieces((prev) => {
    if (!prev[sq]) return prev
    const next = { ...prev }; delete next[sq]; return next
  })

  // ── FEN box ───────────────────────────────────────────────────────────────
  const commitFen = () => {
    if (fenDraft === null) return
    const parsed = parseFenLoose(fenDraft)
    if (!parsed) { setFenError("That doesn't look like a FEN."); return }
    setPieces(parsed.pieces); setTurn(parsed.turn); setCastlingOff(parsed.off)
    setFenDraft(null); setFenError('')
  }

  const toggleRight = (r) => setCastlingOff((o) => ({ ...o, [r]: !o[r] }))
  const rightLabel = { K: 'White O-O', Q: 'White O-O-O', k: 'Black O-O', q: 'Black O-O-O' }

  return (
    <div className="ed">
      {notice && <div className={`scan-notice scan-notice--${notice.kind}`} role="status">{notice.text}</div>}

      {imageUrl && (
        <div className="ed-shot">
          <button type="button" className="ed-shot-toggle" onClick={() => setShowShot((s) => !s)}>
            {showShot ? 'Hide' : 'Show'} your screenshot
          </button>
          {showShot && <img className="ed-shot-img" src={imageUrl} alt="Your uploaded screenshot, for comparison" />}
        </div>
      )}

      <div ref={wrapRef} className="ed-board">
        <Chessboard
          id="editor-board"
          position={pieces}
          boardWidth={boardWidth}
          boardOrientation={flipped ? 'black' : 'white'}
          onPieceDrop={onPieceDrop}
          onPieceDropOffBoard={onPieceDropOffBoard}
          onSquareClick={onSquareClick}
          onSquareRightClick={onSquareRightClick}
          onPromotionCheck={() => false}
          areArrowsAllowed={false}
          animationDuration={0}
          customBoardStyle={{ borderRadius: '8px', boxShadow: '0 12px 48px rgba(0,0,0,0.6)' }}
        />
      </div>
      <p className="form-hint ed-hint">
        Drag pieces to move them, or pick a piece below and tap squares to place it.
        Drag a piece off the board (or right-click it) to remove it.
      </p>

      {/* Palette */}
      <div className="ed-palette" role="toolbar" aria-label="Piece palette">
        {[WHITE_SET, BLACK_SET].map((set, i) => (
          <div className="ed-palette-row" key={i}>
            {set.map((code) => (
              <button
                key={code}
                type="button"
                className={`ed-tool ed-tool--${code[0]}${tool === code ? ' ed-tool--on' : ''}`}
                onClick={() => setTool((t) => (t === code ? null : code))}
                aria-pressed={tool === code}
                aria-label={pieceName(code)}
                title={pieceName(code)}
              >{GLYPH[code]}</button>
            ))}
            {i === 1 && (
              <button
                type="button"
                className={`ed-tool ed-tool--erase${tool === 'erase' ? ' ed-tool--on' : ''}`}
                onClick={() => setTool((t) => (t === 'erase' ? null : 'erase'))}
                aria-pressed={tool === 'erase'}
                aria-label="Eraser"
                title="Eraser"
              >⌫</button>
            )}
          </div>
        ))}
      </div>

      {/* Position settings */}
      <div className="ed-row">
        <div className="ed-seg" role="radiogroup" aria-label="Side to move">
          {['w', 'b'].map((t) => (
            <button
              key={t} type="button" role="radio" aria-checked={turn === t}
              className={`ed-seg-btn${turn === t ? ' ed-seg-btn--on' : ''}`}
              onClick={() => setTurn(t)}
            >
              <span className={`side-dot side-dot--${t}`} /> {t === 'w' ? 'White' : 'Black'} to move
            </button>
          ))}
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setFlipped((f) => !f)}>⇅ Flip board</button>
      </div>

      <div className="ed-castle">
        <span className="ed-castle-label">Castling</span>
        {['K', 'Q', 'k', 'q'].map((r) => (
          <label key={r} className={`ed-check${allowed[r] ? '' : ' ed-check--off'}`}>
            <input
              type="checkbox"
              checked={allowed[r] && !castlingOff[r]}
              disabled={!allowed[r]}
              onChange={() => toggleRight(r)}
            />
            {rightLabel[r]}
          </label>
        ))}
      </div>

      <div className="ed-row ed-row--tools">
        <button type="button" className="btn btn--ghost btn--sm"
          onClick={() => { setPieces(placementToPieces(START_PLACEMENT)); setTurn('w'); setCastlingOff({}) }}>
          Starting position
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPieces({})}>Clear board</button>
        {onChangeImage && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onChangeImage}>Use another image</button>
        )}
      </div>

      {/* FEN */}
      <div className="form-group">
        <label className="form-label" htmlFor="ed-fen">FEN</label>
        <input
          id="ed-fen"
          className={`form-input ed-fen${fenError ? ' form-input--error' : ''}`}
          value={fenDraft ?? fen}
          onChange={(e) => { setFenDraft(e.target.value); setFenError('') }}
          onBlur={commitFen}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitFen() } }}
          spellCheck={false}
          autoComplete="off"
        />
        {fenError
          ? <p className="form-error">{fenError}</p>
          : <p className="form-hint">Edited by the board above — or paste a FEN here and press Enter.</p>}
      </div>

      {problems.length > 0 && (
        <ul className="ed-problems" role="alert">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </div>
  )
}
