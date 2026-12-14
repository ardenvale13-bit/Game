export type Color = 'w' | 'b';
export type PieceType = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
export type Piece = { color: Color; type: PieceType } | null;
export type Board = Piece[][];
export type Pos = [number, number];

export function initialBoard(): Board {
  const b: Board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const back: PieceType[] = ['R','N','B','Q','K','B','N','R'];
  for (let c = 0; c < 8; c++) {
    b[0][c] = { color: 'b', type: back[c] };
    b[1][c] = { color: 'b', type: 'P' };
    b[6][c] = { color: 'w', type: 'P' };
    b[7][c] = { color: 'w', type: back[c] };
  }
  return b;
}

function cloneBoard(b: Board): Board {
  return b.map(row => row.map(cell => cell ? { ...cell } : null));
}

export function findKing(board: Board, color: Color): Pos {
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++)
      if (board[r][c]?.color === color && board[r][c]?.type === 'K') return [r, c];
  return [-1, -1];
}

function isAttacked(board: Board, pos: Pos, byColor: Color): boolean {
  const [tr, tc] = pos;
  for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    const r = tr + dr, c = tc + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c]?.color === byColor && board[r][c]?.type === 'N') return true;
  }
  const pDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const r = tr + pDir, c = tc + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c]?.color === byColor && board[r][c]?.type === 'P') return true;
  }
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (dr === 0 && dc === 0) continue;
    const r = tr + dr, c = tc + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c]?.color === byColor && board[r][c]?.type === 'K') return true;
  }
  for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]] as [number,number][]) {
    for (let i = 1; i < 8; i++) {
      const r = tr + dr * i, c = tc + dc * i;
      if (r < 0 || r >= 8 || c < 0 || c >= 8) break;
      if (board[r][c]) { if (board[r][c]!.color === byColor && (board[r][c]!.type === 'R' || board[r][c]!.type === 'Q')) return true; break; }
    }
  }
  for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]] as [number,number][]) {
    for (let i = 1; i < 8; i++) {
      const r = tr + dr * i, c = tc + dc * i;
      if (r < 0 || r >= 8 || c < 0 || c >= 8) break;
      if (board[r][c]) { if (board[r][c]!.color === byColor && (board[r][c]!.type === 'B' || board[r][c]!.type === 'Q')) return true; break; }
    }
  }
  return false;
}

export function inCheck(board: Board, color: Color): boolean {
  return isAttacked(board, findKing(board, color), color === 'w' ? 'b' : 'w');
}

export interface Move { from: Pos; to: Pos; promotion?: PieceType; castle?: 'K' | 'Q'; enPassant?: boolean }

export function resolveChessMove(board: Board, color: Color, castling: Record<string, boolean>, ep: Pos | null, input: unknown): Move | null {
  if (!input || typeof input !== 'object') return null;
  const move = input as Partial<Move>;
  if (!Array.isArray(move.from) || !Array.isArray(move.to)) return null;
  return getLegalMoves(board, color, castling, ep).find(m => m.from[0] === move.from![0] && m.from[1] === move.from![1]
    && m.to[0] === move.to![0] && m.to[1] === move.to![1] && m.promotion === move.promotion) ?? null;
}

function generateMoves(board: Board, color: Color, castling: Record<string, boolean>, epSquare: Pos | null): Move[] {
  const moves: Move[] = [];
  const opp = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = board[r][c];
    if (!p || p.color !== color) continue;
    const add = (tr: number, tc: number, promo?: PieceType) => { moves.push({ from: [r, c], to: [tr, tc], promotion: promo }); };
    switch (p.type) {
      case 'P': {
        const dir = color === 'w' ? -1 : 1;
        const start = color === 'w' ? 6 : 1;
        const promo = color === 'w' ? 0 : 7;
        if (r + dir >= 0 && r + dir < 8 && !board[r + dir][c]) {
          if (r + dir === promo) { for (const pt of ['Q','R','B','N'] as PieceType[]) add(r + dir, c, pt); }
          else { add(r + dir, c); if (r === start && !board[r + dir * 2][c]) add(r + dir * 2, c); }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc >= 8 || r + dir < 0 || r + dir >= 8) continue;
          if (board[r + dir][nc]?.color === opp) {
            if (r + dir === promo) { for (const pt of ['Q','R','B','N'] as PieceType[]) add(r + dir, nc, pt); }
            else add(r + dir, nc);
          }
          if (epSquare && epSquare[0] === r + dir && epSquare[1] === nc) moves.push({ from: [r, c], to: [r + dir, nc], enPassant: true });
        }
        break;
      }
      case 'N':
        for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])
          { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc]?.color !== color) add(nr, nc); }
        break;
      case 'K':
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc]?.color !== color) add(nr, nc);
        }
        if (!inCheck(board, color)) {
          const row = color === 'w' ? 7 : 0;
          if (castling[`${color}K`] && !board[row][5] && !board[row][6] && !isAttacked(board, [row, 5], opp) && !isAttacked(board, [row, 6], opp))
            moves.push({ from: [r, c], to: [row, 6], castle: 'K' });
          if (castling[`${color}Q`] && !board[row][3] && !board[row][2] && !board[row][1] && !isAttacked(board, [row, 3], opp) && !isAttacked(board, [row, 2], opp))
            moves.push({ from: [r, c], to: [row, 2], castle: 'Q' });
        }
        break;
      default: {
        const dirs: [number, number][] = [];
        if (p.type === 'R' || p.type === 'Q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
        if (p.type === 'B' || p.type === 'Q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
        for (const [dr, dc] of dirs) for (let i = 1; i < 8; i++) {
          const nr = r + dr * i, nc = c + dc * i;
          if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) break;
          if (board[nr][nc]) { if (board[nr][nc]!.color !== color) add(nr, nc); break; }
          add(nr, nc);
        }
      }
    }
  }
  return moves;
}

export function applyMoveToBoard(board: Board, move: Move): Board {
  const b = cloneBoard(board);
  const piece = b[move.from[0]][move.from[1]]!;
  b[move.from[0]][move.from[1]] = null;
  if (move.enPassant) b[piece.color === 'w' ? move.to[0] + 1 : move.to[0] - 1][move.to[1]] = null;
  if (move.castle) {
    const row = move.from[0];
    if (move.castle === 'K') { b[row][5] = b[row][7]; b[row][7] = null; }
    else { b[row][3] = b[row][0]; b[row][0] = null; }
  }
  b[move.to[0]][move.to[1]] = move.promotion ? { color: piece.color, type: move.promotion } : piece;
  return b;
}

export function getLegalMoves(board: Board, color: Color, castling: Record<string, boolean>, epSquare: Pos | null): Move[] {
  return generateMoves(board, color, castling, epSquare).filter(m => !inCheck(applyMoveToBoard(board, m), color));
}

export function updateCastling(c: Record<string, boolean>, move: Move): Record<string, boolean> {
  const n = { ...c };
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  if (fr === 7 && fc === 4) { n.wK = false; n.wQ = false; }
  if (fr === 0 && fc === 4) { n.bK = false; n.bQ = false; }
  if (fr === 7 && fc === 0) n.wQ = false; if (fr === 7 && fc === 7) n.wK = false;
  if (fr === 0 && fc === 0) n.bQ = false; if (fr === 0 && fc === 7) n.bK = false;
  if (tr === 0 && tc === 0) n.bQ = false; if (tr === 0 && tc === 7) n.bK = false;
  if (tr === 7 && tc === 0) n.wQ = false; if (tr === 7 && tc === 7) n.wK = false;
  return n;
}

export function getEpSquare(board: Board, move: Move): Pos | null {
  const piece = board[move.from[0]][move.from[1]];
  if (piece?.type === 'P' && Math.abs(move.to[0] - move.from[0]) === 2)
    return [(move.from[0] + move.to[0]) / 2, move.from[1]];
  return null;
}

