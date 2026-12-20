import { Chess } from 'chess.js'

// A "pieces" object maps squares to react-chessboard piece codes:
//   { e1: 'wK', e8: 'bK', a2: 'wP', ... }   (colour letter + upper-case piece)

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1]

export const START_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'

/** 'rnbq…/…' → { a8: 'bR', … }. Returns null if the placement is malformed. */
export function placementToPieces(placement) {
  const rows = String(placement || '').trim().split('/')
  if (rows.length !== 8) return null
  const pieces = {}
  for (let r = 0; r < 8; r++) {
    let f = 0
    for (const ch of rows[r]) {
      if (/[1-8]/.test(ch)) { f += Number(ch); continue }
      if (!/[prnbqkPRNBQK]/.test(ch) || f > 7) return null
      const colour = ch === ch.toUpperCase() ? 'w' : 'b'
      pieces[FILES[f] + RANKS[r]] = colour + ch.toUpperCase()
      f++
    }
    if (f !== 8) return null
  }
  return pieces
}

/** { a8: 'bR', … } → 'rnbq…/…' */
export function piecesToPlacement(pieces) {
  return RANKS.map((rank) => {
    let out = ''
    let empty = 0
    for (const file of FILES) {
      const p = pieces[file + rank]
      if (!p) { empty++; continue }
      if (empty) { out += empty; empty = 0 }
      out += p[0] === 'w' ? p[1] : p[1].toLowerCase()
    }
    if (empty) out += empty
    return out
  }).join('/')
}

/** Castling rights that are physically possible (king + rook on home squares). */
export function allowedCastling(pieces) {
  return {
    K: pieces.e1 === 'wK' && pieces.h1 === 'wR',
    Q: pieces.e1 === 'wK' && pieces.a1 === 'wR',
    k: pieces.e8 === 'bK' && pieces.h8 === 'bR',
    q: pieces.e8 === 'bK' && pieces.a8 === 'bR',
  }
}

/**
 * Effective castling string. `off` is the set of rights the user has
 * switched off, e.g. { K: true }. Everything that is possible and not
 * switched off is on.
 */
export function castlingString(pieces, off = {}) {
  const allowed = allowedCastling(pieces)
  const s = ['K', 'Q', 'k', 'q'].filter((r) => allowed[r] && !off[r]).join('')
  return s || '-'
}

export function composeFen(pieces, turn, off = {}) {
  return `${piecesToPlacement(pieces)} ${turn} ${castlingString(pieces, off)} - 0 1`
}

/**
 * Parse whatever the user pastes into the FEN box: a full FEN or just the
 * piece placement. Returns { pieces, turn, off } or null.
 */
export function parseFenLoose(text) {
  const parts = String(text || '').trim().split(/\s+/)
  if (!parts[0]) return null
  const pieces = placementToPieces(parts[0])
  if (!pieces) return null
  const turn = parts[1] === 'b' ? 'b' : 'w'
  const off = {}
  if (parts[2]) {
    const allowed = allowedCastling(pieces)
    for (const r of ['K', 'Q', 'k', 'q']) {
      if (allowed[r] && !parts[2].includes(r)) off[r] = true
    }
  }
  return { pieces, turn, off }
}

/** Human-readable problems that would make the position unusable. */
export function validatePosition(pieces, turn, off = {}) {
  const errors = []
  const count = { w: {}, b: {} }
  for (const [sq, p] of Object.entries(pieces)) {
    const c = p[0]; const t = p[1]
    count[c][t] = (count[c][t] || 0) + 1
    if (t === 'P' && (sq[1] === '1' || sq[1] === '8')) {
      errors.push(`A pawn can't stand on ${sq}.`)
    }
  }
  for (const [c, name] of [['w', 'White'], ['b', 'Black']]) {
    const n = count[c]
    const total = Object.values(n).reduce((a, b) => a + b, 0)
    if ((n.K || 0) !== 1) errors.push(`${name} needs exactly one king (found ${n.K || 0}).`)
    if ((n.P || 0) > 8) errors.push(`${name} has ${n.P} pawns — the maximum is 8.`)
    if (total > 16) errors.push(`${name} has ${total} pieces — the maximum is 16.`)
  }
  if (errors.length) return errors

  // Side NOT to move must not be in check, and chess.js must accept the FEN.
  try {
    const fen = composeFen(pieces, turn, off)
    new Chess(fen)
    const other = turn === 'w' ? 'b' : 'w'
    try {
      if (new Chess(composeFen(pieces, other, {})).isCheck()) {
        errors.push(`${other === 'w' ? 'White' : 'Black'} is in check but it isn't their move — switch the side to move.`)
      }
    } catch { /* the flipped FEN being rejected is not our problem */ }
  } catch (e) {
    errors.push(`This position isn't valid: ${String(e.message || e).replace(/^Invalid FEN:\s*/i, '')}`)
  }
  return errors
}

export function sideName(turn) { return turn === 'b' ? 'Black' : 'White' }
