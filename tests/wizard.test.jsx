import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// Stub board: records its props so tests can "drag" and "click" like a user would.
const boards = {}
vi.mock('react-chessboard', () => ({
  Chessboard: (props) => { boards[props.id] = props; return <div data-testid={props.id} data-pos={typeof props.position === 'string' ? props.position : JSON.stringify(props.position)} /> },
}))
const recognize = vi.fn()
vi.mock('../src/lib/boardRecognizer', () => ({
  recognizeBoardImage: (...a) => recognize(...a),
  warmUpRecognizer: () => {},
}))

import AddFlashcard from '../src/components/AddFlashcard'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'
const png = () => new File([new Uint8Array([1, 2, 3])], 'board.png', { type: 'image/png' })

beforeEach(() => {
  cleanup(); recognize.mockReset()
  for (const k of Object.keys(boards)) delete boards[k]
  global.URL.createObjectURL = vi.fn(() => 'blob:x'); global.URL.revokeObjectURL = vi.fn()
  window.confirm = vi.fn(() => true)
})

async function upload(user, file = png()) {
  await user.upload(screen.getByTestId('scan-input'), file)
}

describe('screenshot → flashcard wizard', () => {
  it('upload → edit → best move → create, producing both FENs', async () => {
    recognize.mockResolvedValue({ placement: START, orientation: 'white', reliable: true })
    const onAdd = vi.fn(); const user = userEvent.setup()
    render(<AddFlashcard onAdd={onAdd} onClose={vi.fn()} />)
    await upload(user)

    await screen.findByText('Check the position')
    expect(screen.getByLabelText('FEN')).toHaveValue(`${START} w KQkq - 0 1`)
    await user.click(screen.getByRole('button', { name: /Next: play the best move/ }))

    await screen.findByText('Play the best move')
    expect(screen.getByRole('button', { name: 'Create flashcard' })).toBeDisabled()
    act(() => { expect(boards['move-board'].onPieceDrop('e2', 'e4')).toBe(true) })
    await screen.findByText('e4')
    await user.click(screen.getByRole('button', { name: /Tactics/ }))
    await user.type(screen.getByLabelText(/Name \/ Label/), 'King pawn')
    await user.click(screen.getByRole('button', { name: 'Create flashcard' }))

    expect(onAdd).toHaveBeenCalledWith({
      category: 'tactics',
      fen: `${START} w KQkq - 0 1`,
      bestMove: 'e2e4',
      bestMoveFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      label: 'King pawn',
      pgn: undefined,
    })
  })

  it('requires a category and a played move', async () => {
    recognize.mockResolvedValue({ placement: START, orientation: 'white', reliable: true })
    const onAdd = vi.fn(); const user = userEvent.setup()
    render(<AddFlashcard onAdd={onAdd} onClose={vi.fn()} />)
    await upload(user)
    await user.click(await screen.findByRole('button', { name: /Next: play/ }))
    act(() => { boards['move-board'].onPieceDrop('g1', 'f3') })
    await user.click(screen.getByRole('button', { name: 'Create flashcard' }))
    expect(await screen.findByText('Please select a category.')).toBeInTheDocument
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('rejects illegal moves and supports undo', async () => {
    recognize.mockResolvedValue({ placement: START, orientation: 'white', reliable: true })
    const user = userEvent.setup()
    render(<AddFlashcard onAdd={vi.fn()} onClose={vi.fn()} />)
    await upload(user)
    await user.click(await screen.findByRole('button', { name: /Next: play/ }))
    act(() => { expect(boards['move-board'].onPieceDrop('e2', 'e5')).toBe(false) })
    expect(screen.queryByText('Best move:')).toBeNull()
    act(() => { boards['move-board'].onPieceDrop('d2', 'd4') })
    await screen.findByText('Best move:')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.queryByText('Best move:')).toBeNull()
  })

  it('click-click works and handles promotion with a piece chooser', async () => {
    recognize.mockResolvedValue({ placement: '8/4P1k1/8/8/8/8/8/4K3', orientation: 'white', reliable: true })
    const onAdd = vi.fn(); const user = userEvent.setup()
    render(<AddFlashcard onAdd={onAdd} onClose={vi.fn()} />)
    await upload(user)
    await user.click(await screen.findByRole('button', { name: /Next: play/ }))
    act(() => { boards['move-board'].onSquareClick('e7') })
    act(() => { boards['move-board'].onSquareClick('e8') })
    await user.click(await screen.findByRole('button', { name: 'Knight' }))
    await screen.findByText('e8=N+')
    await user.click(screen.getByRole('button', { name: /Endgame/ }))
    await user.click(screen.getByRole('button', { name: 'Create flashcard' }))
    expect(onAdd.mock.calls[0][0]).toMatchObject({ bestMove: 'e7e8n', category: 'endgame' })
  })

  it('guesses Black to move from a Black-side screenshot, and shows the warning for low confidence', async () => {
    recognize.mockResolvedValue({ placement: START, orientation: 'black', reliable: false })
    const user = userEvent.setup()
    render(<AddFlashcard onAdd={vi.fn()} onClose={vi.fn()} />)
    await upload(user)
    await screen.findByText('Check the position')
    expect(screen.getByLabelText('FEN').value).toMatch(/ b KQkq/)
    expect(screen.getByText(/Low confidence/)).toBeInTheDocument()
    expect(boards['editor-board'].boardOrientation).toBe('black')
  })

  it('editing: place, erase, move, and block Next on an invalid position', async () => {
    recognize.mockResolvedValue({ placement: START, orientation: 'white', reliable: true })
    const user = userEvent.setup()
    render(<AddFlashcard onAdd={vi.fn()} onClose={vi.fn()} />)
    await upload(user)
    await screen.findByText('Check the position')
    const next = screen.getByRole('button', { name: /Next: play/ })
    expect(next).toBeEnabled()

    // remove the white king with right-click → invalid
    act(() => boards['editor-board'].onSquareRightClick('e1'))
    expect(await screen.findByText(/White needs exactly one king/)).toBeInTheDocument()
    expect(next).toBeDisabled()
    // castling checkbox for White is now disabled, black ones remain
    expect(screen.getByLabelText('White O-O')).toBeDisabled()
    expect(screen.getByLabelText('Black O-O')).toBeEnabled()

    // place it back with the palette tool
    await user.click(screen.getByRole('button', { name: 'White king' }))
    act(() => boards['editor-board'].onSquareClick('e1'))
    await waitFor(() => expect(next).toBeEnabled())

    // drag a piece to a new square
    act(() => { boards['editor-board'].onPieceDrop('a2', 'a4') })
    expect(screen.getByLabelText('FEN').value).toMatch(/^rnbqkbnr\/pppppppp\/8\/8\/P7\/8\/1PPPPPPP\/RNBQKBNR/)

    // switch castling off + side to move
    await user.click(screen.getByLabelText('Black O-O'))
    await user.click(screen.getByRole('radio', { name: /Black to move/ }))
    expect(screen.getByLabelText('FEN').value).toMatch(/ b KQq - 0 1$/)

    // FEN box can load a different position
    const fen = screen.getByLabelText('FEN')
    await user.clear(fen); await user.type(fen, '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1{Enter}')
    expect(boards['editor-board'].position).toEqual({ e8: 'bK', e2: 'wP', e1: 'wK' })
  })

  it('shows a friendly error when no board is found, and for non-images', async () => {
    recognize.mockResolvedValue(null)
    const user = userEvent.setup({ applyAccept: false })
    render(<AddFlashcard onAdd={vi.fn()} onClose={vi.fn()} />)
    await upload(user)
    expect(await screen.findByText(/Couldn't find a chessboard/)).toBeInTheDocument()
    await upload(user, new File(['x'], 'notes.txt', { type: 'text/plain' }))
    expect(await screen.findByText(/not an image/)).toBeInTheDocument()
  })

  it('shows a clear message if the recogniser fails to load', async () => {
    recognize.mockRejectedValue(new Error('network'))
    const user = userEvent.setup()
    render(<AddFlashcard onAdd={vi.fn()} onClose={vi.fn()} />)
    await upload(user)
    expect(await screen.findByText(/Couldn't load the image reader/)).toBeInTheDocument()
    // fallbacks still available
    await user.click(screen.getByRole('button', { name: 'Set up a position by hand' }))
    expect(await screen.findByText('Check the position')).toBeInTheDocument()
  })

  it('accepts a pasted image', async () => {
    recognize.mockResolvedValue({ placement: START, orientation: 'white', reliable: true })
    render(<AddFlashcard onAdd={vi.fn()} onClose={vi.fn()} />)
    const file = png()
    const ev = new Event('paste', { bubbles: true, cancelable: true })
    ev.clipboardData = { items: [{ type: 'image/png', getAsFile: () => file }] }
    act(() => { window.dispatchEvent(ev) })
    await screen.findByText('Check the position')
    expect(recognize).toHaveBeenCalledWith(file)
  })

  it('keeps the classic two-FEN form as a fallback', async () => {
    const onAdd = vi.fn(); const user = userEvent.setup()
    render(<AddFlashcard onAdd={onAdd} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Paste two FENs instead' }))
    await user.click(screen.getByRole('button', { name: /Tactics/ }))
    await user.type(screen.getByLabelText(/Starting Position FEN/), `${START} w KQkq - 0 1`)
    await user.type(screen.getByLabelText(/FEN After Best Move/), 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')
    await user.click(screen.getByRole('button', { name: 'Save Flashcard' }))
    expect(onAdd.mock.calls[0][0]).toMatchObject({ category: 'tactics', bestMove: 'e2e4' })
  })

  it('asks before discarding work, but not before closing the empty dialog', async () => {
    recognize.mockResolvedValue({ placement: START, orientation: 'white', reliable: true })
    const onClose = vi.fn(); const user = userEvent.setup()
    render(<AddFlashcard onAdd={vi.fn()} onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(window.confirm).not.toHaveBeenCalled(); expect(onClose).toHaveBeenCalledTimes(1)
    await upload(user); await screen.findByText('Check the position')
    window.confirm = vi.fn(() => false)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(window.confirm).toHaveBeenCalled(); expect(onClose).toHaveBeenCalledTimes(1)
  })
})
