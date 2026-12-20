import { useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { useElementWidth } from './BoardEditor'

const PROMO = [
  { id: 'q', glyph: { w: '♕', b: '♛' }, label: 'Queen' },
  { id: 'r', glyph: { w: '♖', b: '♜' }, label: 'Rook' },
  { id: 'b', glyph: { w: '♗', b: '♝' }, label: 'Bishop' },
  { id: 'n', glyph: { w: '♘', b: '♞' }, label: 'Knight' },
]

/**
 * Lets the user play the single best move on the confirmed position.
 * Reports the result upward via onMove({ uci, san, fenAfter }) or onMove(null).
 */
export default function MoveStage({ fenBefore, played, onMove }) {
  const game = useMemo(() => new Chess(fenBefore), [fenBefore])
  const turn = game.turn()
  const [flipped, setFlipped] = useState(turn === 'b')
  const [selected, setSelected] = useState(null)
  const [pending, setPending] = useState(null)   // promotion waiting for a piece choice
  const wrapRef = useRef(null)
  const boardWidth = useElementWidth(wrapRef)
  const noMoves = game.moves().length === 0

  const legalFrom = (sq) => game.moves({ square: sq, verbose: true })

  const commit = (from, to, promotion) => {
    const g = new Chess(fenBefore)
    let m
    try { m = g.move({ from, to, promotion }) } catch { return false }
    if (!m) return false
    setSelected(null); setPending(null)
    onMove({ uci: m.from + m.to + (m.promotion ?? ''), san: m.san, from: m.from, to: m.to, fenAfter: g.fen() })
    return true
  }

  const attempt = (from, to) => {
    const options = legalFrom(from).filter((m) => m.to === to)
    if (!options.length) return false
    if (options.some((m) => m.promotion)) { setPending({ from, to }); setSelected(null); return false }
    return commit(from, to)
  }

  const onPieceDrop = (from, to) => (played ? false : attempt(from, to))

  const onSquareClick = (sq) => {
    if (played || pending) return
    if (selected && selected !== sq && legalFrom(selected).some((m) => m.to === sq)) {
      attempt(selected, sq); return
    }
    const piece = game.get(sq)
    setSelected(piece && piece.color === turn && legalFrom(sq).length ? sq : null)
  }

  const undo = () => { setSelected(null); setPending(null); onMove(null) }

  const highlights = {}
  if (selected) {
    highlights[selected] = { background: 'rgba(201,148,26,0.45)' }
    legalFrom(selected).forEach((m) => {
      highlights[m.to] = {
        background: game.get(m.to)
          ? 'radial-gradient(circle, transparent 58%, rgba(201,148,26,0.55) 60%)'
          : 'radial-gradient(circle, rgba(201,148,26,0.55) 22%, transparent 24%)',
      }
    })
  }
  if (played) {
    highlights[played.from] = { background: 'rgba(34,197,94,0.35)' }
    highlights[played.to]   = { background: 'rgba(34,197,94,0.5)' }
  }

  return (
    <div className="ed">
      <p className="ms-prompt">
        <span className={`side-dot side-dot--${turn}`} />
        {played
          ? 'Best move recorded. Not right? Undo and try again.'
          : <>Play the best move for <strong>{turn === 'w' ? 'White' : 'Black'}</strong> — drag a piece, or tap it and then its destination.</>}
      </p>

      <div ref={wrapRef} className="ed-board">
        <Chessboard
          id="move-board"
          position={played ? played.fenAfter : fenBefore}
          boardWidth={boardWidth}
          boardOrientation={flipped ? 'black' : 'white'}
          onPieceDrop={onPieceDrop}
          onSquareClick={onSquareClick}
          onPromotionCheck={() => false}
          arePiecesDraggable={!played}
          customSquareStyles={highlights}
          areArrowsAllowed={false}
          animationDuration={150}
          customBoardStyle={{ borderRadius: '8px', boxShadow: '0 12px 48px rgba(0,0,0,0.6)' }}
        />
      </div>

      {pending && (
        <div className="ms-promo" role="group" aria-label="Choose promotion piece">
          <span className="ms-promo-label">Promote to</span>
          {PROMO.map((p) => (
            <button key={p.id} type="button" className="ed-tool ed-tool--w" title={p.label} aria-label={p.label}
              onClick={() => commit(pending.from, pending.to, p.id)}>{p.glyph.w}</button>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPending(null)}>Cancel</button>
        </div>
      )}

      {noMoves && <p className="form-error">This position has no legal moves — go back and check the position.</p>}

      {played && (
        <div className="move-preview">
          <span className="move-preview-check">✅</span>
          <span className="move-preview-label">Best move:</span>
          <span className="move-preview-san">{played.san}</span>
          <span className="move-preview-uci">({played.uci})</span>
          <button type="button" className="btn btn--ghost btn--sm ms-undo" onClick={undo}>Undo</button>
        </div>
      )}

      <div className="ed-row ed-row--tools">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setFlipped((f) => !f)}>⇅ Flip board</button>
      </div>
    </div>
  )
}
