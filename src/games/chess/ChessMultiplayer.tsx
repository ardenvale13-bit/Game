// Chess Multiplayer Wrapper
// Host = White (purple), Guest = Black (navy)
// Host owns board state, broadcasts after each move
import { useState, useCallback, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import useLobbyStore from '../../store/lobbyStore';
import { useBoardGameSync } from '../../hooks/useBoardGameSync';
import { restoreBoardState } from '../../lib/boardSession';
import './chess.css';
import { initialBoard, findKing, inCheck, getLegalMoves, updateCastling, getEpSquare, applyMoveToBoard, resolveChessMove } from './chessLogic';
import type { Color, PieceType, Board, Pos, Move } from './chessLogic';

const PIECE_SYMBOLS: Record<string, string> = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};

const PIECE_IMAGES: Record<string, string> = {
  wK: '/chess-purple-king.png', wQ: '/chess-purple-queen.png', wR: '/chess-purple-rook.png',
  wB: '/chess-purple-bishop.png', wN: '/chess-purple-knight-right.png', wP: '/chess-purple-pawn.png',
  bK: '/chess-navy-king.png', bQ: '/chess-navy-queen.png', bR: '/chess-navy-rook.png',
  bB: '/chess-navy-bishop.png', bN: '/chess-navy-knight.png', bP: '/chess-navy-pawn.png',
};

// ---- Chess logic (same as Chess.tsx) ----
// ---- Component ----
interface GameState {
  board: Board;
  turn: Color;
  castling: Record<string, boolean>;
  epSquare: Pos | null;
  scores: { w: number; b: number; draws: number };
  captured: { w: string[]; b: string[] };
  status: 'playing' | 'checkmate' | 'stalemate';
}

export default function ChessMultiplayer() {
  const navigate = useNavigate();
  const { roomCode } = useParams();
  const { currentPlayerId, players, isHost: checkHost, endGame } = useLobbyStore();
  const hostPlayer = checkHost();

  const sync = useBoardGameSync({
    game: 'chess',
    roomCode: roomCode || '',
    playerId: currentPlayerId || '',
    isHost: hostPlayer,
  });

  const [gs, setGs] = useState<GameState>(() => restoreBoardState(roomCode || '', 'chess', {
    board: initialBoard(), turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    epSquare: null,
    scores: { w: 0, b: 0, draws: 0 },
    captured: { w: [], b: [] },
    status: 'playing',
  }));
  const [selected, setSelected] = useState<Pos | null>(null);
  const [legalMoves, setLegalMoves] = useState<Move[]>([]);
  const [promoMove, setPromoMove] = useState<Move | null>(null);

  const myColor: Color = hostPlayer ? 'w' : 'b';
  const isMyTurn = gs.turn === myColor;
  const allLegal = useMemo(() => getLegalMoves(gs.board, gs.turn, gs.castling, gs.epSquare), [gs.board, gs.turn, gs.castling, gs.epSquare]);
  const check = inCheck(gs.board, gs.turn);
  const kingPos = findKing(gs.board, gs.turn);
  const moveTargetSet = useMemo(() => new Set(legalMoves.map(m => `${m.to[0]}-${m.to[1]}`)), [legalMoves]);

  const p1Name = players.find(p => p.isHost)?.name || 'White';
  const p2Name = players.find(p => !p.isHost)?.name || 'Black';

  // Check end conditions
  useEffect(() => {
    if (gs.status !== 'playing') return;
    if (allLegal.length === 0) {
      const newStatus = check ? 'checkmate' : 'stalemate';
      const newScores = { ...gs.scores };
      if (check) {
        const winner = gs.turn === 'w' ? 'b' : 'w';
        newScores[winner] += 1;
      } else {
        newScores.draws += 1;
      }
      const newGs = { ...gs, status: newStatus as GameState['status'], scores: newScores };
      setGs(newGs);
      if (hostPlayer) sync.broadcastState(newGs);
    }
  }, [allLegal.length, check, gs, hostPlayer, sync]);

  const executeMove = useCallback((move: Move) => {
    const capturedPiece = gs.board[move.to[0]][move.to[1]];
    const nb = applyMoveToBoard(gs.board, move);
    const newCaptured = { ...gs.captured };
    if (capturedPiece) {
      newCaptured[gs.turn] = [...newCaptured[gs.turn], PIECE_SYMBOLS[`${capturedPiece.color}${capturedPiece.type}`]];
    }
    if (move.enPassant) {
      const pc = gs.turn === 'w' ? 'b' : 'w';
      newCaptured[gs.turn] = [...newCaptured[gs.turn], PIECE_SYMBOLS[`${pc}P`]];
    }
    const newGs: GameState = {
      ...gs,
      board: nb,
      turn: gs.turn === 'w' ? 'b' : 'w',
      castling: updateCastling(gs.castling, move),
      epSquare: getEpSquare(gs.board, move),
      captured: newCaptured,
    };
    setGs(newGs);
    sync.broadcastState(newGs);
    setSelected(null);
    setLegalMoves([]);
    setPromoMove(null);
  }, [gs, sync]);

  const handleCellClick = useCallback((r: number, c: number) => {
    if (!sync.isReady || gs.status !== 'playing' || !isMyTurn) return;
    const piece = gs.board[r][c];
    if (piece && piece.color === gs.turn) {
      setSelected([r, c]);
      setLegalMoves(allLegal.filter(m => m.from[0] === r && m.from[1] === c));
      return;
    }
    if (selected) {
      const promoMoves = legalMoves.filter(m => m.to[0] === r && m.to[1] === c && m.promotion);
      if (promoMoves.length > 1) { setPromoMove(promoMoves[0]); return; }
      const move = legalMoves.find(m => m.to[0] === r && m.to[1] === c);
      if (move) {
        if (hostPlayer) { executeMove(move); }
        else { sync.sendMove(move); setSelected(null); setLegalMoves([]); }
      } else { setSelected(null); setLegalMoves([]); }
    }
  }, [gs, isMyTurn, selected, legalMoves, allLegal, hostPlayer, executeMove, sync]);

  const handlePromotion = (type: PieceType) => {
    if (!promoMove) return;
    const move: Move = { ...promoMove, promotion: type };
    if (hostPlayer) executeMove(move);
    else { sync.sendMove(move); setSelected(null); setLegalMoves([]); }
    setPromoMove(null);
  };

  // Host receives guest moves
  useEffect(() => {
    if (!hostPlayer || !sync.receivedMove) return;
    const move = sync.receivedMove as Move;
    const legal = gs.turn === 'b' ? resolveChessMove(gs.board, 'b', gs.castling, gs.epSquare, move) : null;
    if (gs.status === 'playing' && legal) executeMove(legal);
    sync.clearMove();
  }, [sync.receivedMove, hostPlayer, gs.turn, executeMove, sync]);

  // Guest receives state
  useEffect(() => {
    if (hostPlayer || !sync.receivedState) return;
    setGs(sync.receivedState as GameState);
    setSelected(null);
    setLegalMoves([]);
  }, [sync.receivedState, hostPlayer]);

  useEffect(() => {
    if (sync.forceEnded) { endGame(); navigate(`/lobby/${roomCode}`); }
  }, [sync.forceEnded, endGame, navigate, roomCode]);

  const reset = () => {
    const s: GameState = {
      board: initialBoard(), turn: 'w',
      castling: { wK: true, wQ: true, bK: true, bQ: true },
      epSquare: null, scores: gs.scores, captured: { w: [], b: [] }, status: 'playing',
    };
    setGs(s);
    sync.broadcastState(s);
    setSelected(null);
    setLegalMoves([]);
  };

  const handleBack = () => { sync.sendForceEnd(); endGame(); navigate(`/lobby/${roomCode}`); };

  const statusText = gs.status === 'checkmate' ? `Checkmate! ${gs.turn === 'w' ? p2Name : p1Name} wins!`
    : gs.status === 'stalemate' ? 'Stalemate - Draw!'
    : !sync.isReady ? 'Connecting...'
    : check ? `${gs.turn === 'w' ? p1Name : p2Name} is in check!`
    : isMyTurn ? 'Your turn!'
    : `Waiting for ${gs.turn === 'w' ? p1Name : p2Name}...`;

  return (
    <div className="solo-game-layout">
      <div className="solo-game-header">
        <button className="btn btn-ghost btn-small" onClick={handleBack}>← Back to Lobby</button>
        <h2 className="solo-game-title">Chess</h2>
        <div className="solo-game-score chess-score">
          <span className="score-w">{p1Name}: {gs.scores.w}</span>
          <span className="score-draw">Draw: {gs.scores.draws}</span>
          <span className="score-b">{p2Name}: {gs.scores.b}</span>
        </div>
      </div>
      <div className="chess-status">{statusText}</div>
      <div className="chess-captured">{gs.captured.w.join(' ')}</div>
      <div className="chess-board">
        {Array.from({ length: 8 }, (_, r) =>
          Array.from({ length: 8 }, (_, c) => {
            const isDark = (r + c) % 2 === 1;
            const piece = gs.board[r][c];
            const isSel = selected?.[0] === r && selected?.[1] === c;
            const isTarget = moveTargetSet.has(`${r}-${c}`);
            const isCapture = isTarget && piece !== null;
            const isCheck2 = check && r === kingPos[0] && c === kingPos[1];
            return (
              <div key={`${r}-${c}`}
                className={`chess-cell ${isDark ? 'dark' : 'light'} ${isSel ? 'selected' : ''} ${isTarget && !isCapture ? 'move-target' : ''} ${isCapture ? 'capture-target' : ''} ${isCheck2 ? 'check' : ''}`}
                onClick={() => handleCellClick(r, c)}>
                {piece && <img className="chess-piece" src={PIECE_IMAGES[`${piece.color}${piece.type}`]} alt={PIECE_SYMBOLS[`${piece.color}${piece.type}`]} draggable={false} />}
              </div>
            );
          })
        )}
      </div>
      <div className="chess-captured">{gs.captured.b.join(' ')}</div>
      {gs.status !== 'playing' && hostPlayer && (
        <button className="btn btn-primary" onClick={reset} style={{ marginTop: '16px' }}>Play Again</button>
      )}
      {promoMove && (
        <div className="chess-promo-overlay" onClick={() => setPromoMove(null)}>
          <div className="chess-promo-modal" onClick={e => e.stopPropagation()}>
            {(['Q','R','B','N'] as PieceType[]).map(type => (
              <button key={type} className="chess-promo-option" onClick={() => handlePromotion(type)}>
                <img src={PIECE_IMAGES[`${gs.turn}${type}`]} alt={PIECE_SYMBOLS[`${gs.turn}${type}`]} style={{ width: '48px', height: '48px' }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
