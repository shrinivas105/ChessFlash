import { useState, useEffect, useRef } from 'react'
import { Chessboard } from 'react-chessboard'
import { Chess } from 'chess.js'

const SIZE     = 10
const CATS     = ['opening', 'tactics', 'endgame']
const BEST_KEY = 'chessflash_challenge_best'

const HL_SELECTED = { background: 'rgba(59,130,246,0.9)', borderRadius: '6px' }
const HL_LEGAL    = { background: 'radial-gradient(circle, rgba(59,130,246,0.55) 28%, transparent 32%)' }
const HL_CAPTURE  = { background: 'radial-gradient(circle, rgba(59,130,246,0.65) 65%, transparent 70%)', borderRadius: '50%' }
const HL_SOLUTION = { background: 'rgba(34,197,94,0.55)', borderRadius: '4px' }

function legalStyles(game, square) {
  const styles = { [square]: HL_SELECTED }
  game.moves({ square, verbose: true }).forEach(({ to, flags }) => {
    styles[to] = flags.includes('c') || flags.includes('e') ? HL_CAPTURE : HL_LEGAL
  })
  return styles
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Draws up to 10 cards, taking turns between the categories so all three are
// represented (4/3/3 in random order). If a category runs out, the others fill in.
function buildChallenge(cards) {
  const pools = shuffle(CATS)
    .map(c => shuffle(cards.filter(x => x.category?.toLowerCase() === c)))
    .filter(p => p.length)
  const picked = []
  let i = 0
  while (picked.length < SIZE && pools.some(p => p.length)) {
    const pool = pools[i % pools.length]
    if (pool.length) picked.push(pool.pop())
    i++
  }
  return shuffle(picked)
}

function uciToSan(fen, uci) {
  try {
    const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || 'q' })
    return m ? m.san : uci
  } catch { return uci }
}

const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 } }
const cap = s => s.charAt(0).toUpperCase() + s.slice(1)

function verdict(pct) {
  if (pct >= 90) return 'Excellent'
  if (pct >= 70) return 'Solid'
  if (pct >= 50) return 'Getting there'
  return 'Keep practising'
}

function Challenge({ cards, onGoHome }) {
  const [deck,       setDeck]       = useState(() => buildChallenge(cards))
  const [index,      setIndex]      = useState(0)
  const [results,    setResults]    = useState([])
  const [status,     setStatus]     = useState('idle')   // idle | correct | wrong
  const [fen,        setFen]        = useState(() => deck[0]?.fen ?? null)
  const [highlights, setHighlights] = useState({})
  const [boardWidth, setBoardWidth] = useState(() => Math.min(window.innerWidth - 32, 480))
  const [prevBest]                  = useState(readBest)
  const selectedRef = useRef(null)

  const card     = deck[index]
  const finished = index >= deck.length
  const correct  = results.filter(r => r.correct).length
  const pct      = deck.length ? Math.round((correct / deck.length) * 100) : 0

  useEffect(() => {
    const update = () => setBoardWidth(Math.min(window.innerWidth - 32, 480))
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  // Reset the board whenever a new card is shown
  useEffect(() => {
    if (!card) return
    setFen(card.fen); setStatus('idle'); setHighlights({}); selectedRef.current = null
  }, [index, deck]) // eslint-disable-line react-hooks/exhaustive-deps

  // Remember the best score
  useEffect(() => {
    if (finished && pct > prevBest) { try { localStorage.setItem(BEST_KEY, String(pct)) } catch {} }
  }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps

  const record = (isCorrect) => {
    setResults(r => [...r, { card, correct: isCorrect }])
    setStatus(isCorrect ? 'correct' : 'wrong')
    if (isCorrect) setHighlights({})
    else setHighlights({ [card.bestMove.slice(0, 2)]: HL_SOLUTION, [card.bestMove.slice(2, 4)]: HL_SOLUTION })
  }

  // One attempt per card: the first legal move decides the result
  const attempt = (from, to) => {
    if (status !== 'idle' || !card) return false
    const g = new Chess(card.fen)
    const promo = g.get(from)?.type === 'p' && (to[1] === '8' || to[1] === '1')
    let move = null
    try { move = g.move({ from, to, promotion: promo ? 'q' : undefined }) } catch { return false }
    if (!move) return false
    selectedRef.current = null
    const ok = (from + to + (promo ? 'q' : '')).toLowerCase() === card.bestMove.trim().toLowerCase()
    record(ok)
    if (ok) setFen(g.fen())
    return ok
  }

  const onSquareClick = (square) => {
    if (status !== 'idle' || !card) return
    const g = new Chess(card.fen)
    const piece = g.get(square), mine = g.turn(), selected = selectedRef.current
    if (!selected) {
      if (piece && piece.color === mine) { selectedRef.current = square; setHighlights(legalStyles(g, square)) }
      return
    }
    if (square === selected) { selectedRef.current = null; setHighlights({}); return }
    if (piece && piece.color === mine) { selectedRef.current = square; setHighlights(legalStyles(g, square)); return }
    attempt(selected, square)
  }

  const onPieceDrop = (from, to) => {
    selectedRef.current = null
    setHighlights({})
    return attempt(from, to)
  }

  const restart = () => {
    const next = buildChallenge(cards)
    setDeck(next); setResults([]); setIndex(0); setStatus('idle'); setHighlights({})
    setFen(next[0]?.fen ?? null)
  }

  // ── No cards ──────────────────────────────────────────────────────────────
  if (!deck.length) {
    return (
      <div className="fc-empty">
        <p>No flashcards yet.</p>
        <p className="fc-empty-hint">Add some from the Home screen first.</p>
        <button className="btn btn--ghost" onClick={onGoHome}>← Back to Home</button>
      </div>
    )
  }

  // ── Result screen ─────────────────────────────────────────────────────────
  if (finished) {
    const best = Math.max(prevBest, pct)
    return (
      <div className="ch-result">
        <p className="ch-kicker">Challenge complete</p>
        <div className={`ch-score ch-score--${pct >= 70 ? 'good' : pct >= 50 ? 'mid' : 'low'}`}>{pct}%</div>
        <p className="ch-sub">{correct} of {deck.length} correct · {verdict(pct)}</p>
        <p className="ch-best">{pct > prevBest && prevBest > 0 ? 'New best score!' : `Best score: ${best}%`}</p>

        <div className="ch-cats">
          {CATS.map(c => {
            const rs = results.filter(r => r.card.category?.toLowerCase() === c)
            return rs.length ? (
              <div key={c} className={`ch-cat fc-badge fc-badge--${c}`}>
                {cap(c)} <strong>{rs.filter(r => r.correct).length}/{rs.length}</strong>
              </div>
            ) : null
          })}
        </div>

        <ol className="ch-review">
          {results.map((r, i) => (
            <li key={i} className={r.correct ? 'ch-ok' : 'ch-miss'}>
              <span className="ch-mark">{r.correct ? '✓' : '✗'}</span>
              <span className="ch-what">{r.card.label || cap(r.card.category)}</span>
              <span className="ch-san">{uciToSan(r.card.fen, r.card.bestMove)}</span>
            </li>
          ))}
        </ol>

        <div className="fc-actions">
          <button className="btn btn--primary" onClick={restart}>↻ New challenge</button>
          <button className="btn btn--ghost" onClick={onGoHome}>← Home</button>
        </div>
      </div>
    )
  }

  // ── Question screen ───────────────────────────────────────────────────────
  const game = new Chess(card.fen)
  const orientation = card.fen.split(' ')[1] === 'b' ? 'black' : 'white'
  const answered = status !== 'idle'

  return (
    <div className="fc">
      <div className="fc-topbar">
        <button className="btn btn--ghost btn--sm" onClick={onGoHome}>← Quit</button>
        <span className="fc-progress">Question {index + 1} / {deck.length} · ✓ {correct}</span>
        {answered
          ? <span className={`fc-badge fc-badge--${card.category?.toLowerCase()}`}>{cap(card.category)}</span>
          : <span className="fc-badge ch-badge-hidden">Challenge</span>}
      </div>

      {answered && card.label && <div className="fc-label">{card.label}</div>}

      <div className="fc-side">
        <span className={`side-dot side-dot--${game.turn()}`} />
        {game.turn() === 'w' ? 'White to move' : 'Black to move'}
      </div>

      <div className="fc-board">
        <Chessboard
          id="challenge-board"
          position={fen}
          onPieceDrop={onPieceDrop}
          onSquareClick={onSquareClick}
          boardOrientation={orientation}
          boardWidth={boardWidth}
          customSquareStyles={highlights}
          animationDuration={150}
          areArrowsAllowed={false}
          arePiecesDraggable={!answered}
          customBoardStyle={{ borderRadius: '8px', boxShadow: '0 12px 48px rgba(0,0,0,0.6)' }}
        />
      </div>

      <div className="fc-feedback">
        {status === 'idle' && (
          <div className="fc-idle-row">
            <p className="hint">One attempt per question. Find the best move.</p>
            <div className="fc-idle-actions">
              <button className="btn btn--ghost btn--sm" onClick={() => record(false)}>Give up</button>
            </div>
          </div>
        )}
        {status === 'correct' && (
          <div className="feedback feedback--correct">
            <div className="feedback-row">
              <span>✅ Correct!</span>
              <button className="btn btn--primary btn--sm" onClick={() => setIndex(i => i + 1)}>
                {index + 1 === deck.length ? 'See result →' : 'Next →'}
              </button>
            </div>
          </div>
        )}
        {status === 'wrong' && (
          <div className="feedback feedback--wrong">
            <div className="feedback-row">
              <p>❌ Best move: <strong className="best-move-san">{uciToSan(card.fen, card.bestMove)}</strong></p>
              <button className="btn btn--primary btn--sm" onClick={() => setIndex(i => i + 1)}>
                {index + 1 === deck.length ? 'See result →' : 'Next →'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default Challenge
