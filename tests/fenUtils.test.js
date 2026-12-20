import { describe, it, expect } from 'vitest'
import {
  START_PLACEMENT, placementToPieces, piecesToPlacement, composeFen,
  allowedCastling, castlingString, parseFenLoose, validatePosition,
} from '../src/lib/fenUtils'

describe('fenUtils', () => {
  it('round-trips placements', () => {
    for (const p of [START_PLACEMENT, '8/8/8/4p1K1/2k1P3/8/8/8', 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R']) {
      expect(piecesToPlacement(placementToPieces(p))).toBe(p)
    }
  })
  it('rejects malformed placements', () => {
    expect(placementToPieces('8/8/8')).toBeNull()
    expect(placementToPieces('9/8/8/8/8/8/8/8')).toBeNull()
    expect(placementToPieces('rnbqkbnrr/8/8/8/8/8/8/8')).toBeNull()
    expect(placementToPieces('xnbqkbnr/8/8/8/8/8/8/8')).toBeNull()
  })
  it('composes the standard start FEN', () => {
    expect(composeFen(placementToPieces(START_PLACEMENT), 'w'))
      .toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
  })
  it('only allows castling when king and rook are home, and honours user switch-off', () => {
    const p = placementToPieces('r3k2r/8/8/8/8/8/8/R3K1N1')
    expect(allowedCastling(p)).toEqual({ K: false, Q: true, k: true, q: true })
    expect(castlingString(p, {})).toBe('Qkq')
    expect(castlingString(p, { q: true })).toBe('Qk')
    expect(castlingString(placementToPieces('4k3/8/8/8/8/8/8/4K3'), {})).toBe('-')
  })
  it('parses a full FEN or a bare placement', () => {
    const full = parseFenLoose('r3k2r/8/8/8/8/8/8/R3K2R b Kq - 0 1')
    expect(full.turn).toBe('b')
    expect(full.off).toEqual({ Q: true, k: true })
    const bare = parseFenLoose(START_PLACEMENT)
    expect(bare.turn).toBe('w'); expect(bare.off).toEqual({})
    expect(parseFenLoose('garbage')).toBeNull()
  })
  it('validates positions', () => {
    const ok = placementToPieces(START_PLACEMENT)
    expect(validatePosition(ok, 'w')).toEqual([])
    expect(validatePosition({}, 'w').join(' ')).toMatch(/White needs exactly one king/)
    const pawnOnBack = { ...placementToPieces('4k3/8/8/8/8/8/8/4K3'), a8: 'wP' }
    expect(validatePosition(pawnOnBack, 'w').join(' ')).toMatch(/pawn can't stand on a8/)
    // black king in check from the rook, but it's White to move -> illegal
    const illegal = placementToPieces('4k3/8/8/8/8/8/8/4RK2')
    expect(validatePosition(illegal, 'w').join(' ')).toMatch(/Black is in check/)
    expect(validatePosition(illegal, 'b')).toEqual([])
  })
})
