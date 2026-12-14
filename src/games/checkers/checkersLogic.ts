export const SIZE = 8;

export type Piece = { player: 1 | 2; king: boolean } | null;
export type Board = Piece[][];
export type Pos = [number, number];

export function resolveCheckersMove(board: Board, player: 1 | 2, input: unknown) {
  if (!input || typeof input !== 'object') return null;
  const move = input as { from?: Pos; to?: Pos; captures?: Pos[] };
  if (!Array.isArray(move.from) || !Array.isArray(move.to) || !Array.isArray(move.captures)) return null;
  for (const legal of getValidMoves(board, player)) {
    if (legal.from[0] !== move.from[0] || legal.from[1] !== move.from[1]) continue;
    const piece = board[legal.from[0]][legal.from[1]]!;
    const targets = legal.captures.length ? getMultiJumps(board, legal.from, player, piece.king) : [legal];
    for (const target of targets) {
      if (target.to[0] === move.to[0] && target.to[1] === move.to[1] && JSON.stringify(target.captures) === JSON.stringify(move.captures)) return { from: legal.from, to: target.to, captures: target.captures };
    }
  }
  return null;
}

export function createBoard(): Board {
  const b: Board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < SIZE; c++)
      if ((r + c) % 2 === 1) b[r][c] = { player: 2, king: false };
  for (let r = 5; r < 8; r++)
    for (let c = 0; c < SIZE; c++)
      if ((r + c) % 2 === 1) b[r][c] = { player: 1, king: false };
  return b;
}

function cloneBoard(b: Board): Board {
  return b.map(row => row.map(cell => cell ? { ...cell } : null));
}

export function getValidMoves(board: Board, player: 1 | 2) {
  const moves: { from: Pos; to: Pos; captures: Pos[] }[] = [];
  const jumps: typeof moves = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const p = board[r][c];
      if (!p || p.player !== player) continue;
      const dirs = p.king ? [[-1,-1],[-1,1],[1,-1],[1,1]] : player === 1 ? [[-1,-1],[-1,1]] : [[1,-1],[1,1]];
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (!board[nr][nc]) {
          moves.push({ from: [r, c], to: [nr, nc], captures: [] });
        } else if (board[nr][nc]?.player !== player) {
          const jr = nr + dr, jc = nc + dc;
          if (jr >= 0 && jr < SIZE && jc >= 0 && jc < SIZE && !board[jr][jc])
            jumps.push({ from: [r, c], to: [jr, jc], captures: [[nr, nc]] });
        }
      }
    }
  }
  return jumps.length > 0 ? jumps : moves;
}

export function getMultiJumps(board: Board, pos: Pos, player: 1 | 2, isKing: boolean) {
  const results: { to: Pos; captures: Pos[] }[] = [];
  function dfs(r: number, c: number, b: Board, captured: Pos[], king: boolean) {
    let found = false;
    const currentDirs = king ? [[-1,-1],[-1,1],[1,-1],[1,1]] : player === 1 ? [[-1,-1],[-1,1]] : [[1,-1],[1,1]];
    for (const [dr, dc] of currentDirs) {
      const mr = r + dr, mc = c + dc;
      if (mr < 0 || mr >= SIZE || mc < 0 || mc >= SIZE) continue;
      if (b[mr][mc]?.player === player || b[mr][mc] === null) continue;
      if (captured.some(([cr, cc]) => cr === mr && cc === mc)) continue;
      const jr = mr + dr, jc = mc + dc;
      if (jr < 0 || jr >= SIZE || jc < 0 || jc >= SIZE) continue;
      if (b[jr][jc] !== null && !(jr === pos[0] && jc === pos[1])) continue;
      found = true;
      const nb = cloneBoard(b);
      nb[mr][mc] = null;
      const becameKing = king || (player === 1 && jr === 0) || (player === 2 && jr === 7);
      dfs(jr, jc, nb, [...captured, [mr, mc]], becameKing);
    }
    if (!found && captured.length > 0) results.push({ to: [r, c], captures: [...captured] });
  }
  dfs(pos[0], pos[1], board, [], isKing);
  return results;
}

export function applyMove(board: Board, from: Pos, to: Pos, captures: Pos[]): Board {
  const b = cloneBoard(board);
  const piece = b[from[0]][from[1]]!;
  b[from[0]][from[1]] = null;
  for (const [cr, cc] of captures) b[cr][cc] = null;
  if (piece.player === 1 && to[0] === 0) piece.king = true;
  if (piece.player === 2 && to[0] === 7) piece.king = true;
  b[to[0]][to[1]] = piece;
  return b;
}

export function countPieces(board: Board, player: 1 | 2) {
  let n = 0;
  for (const row of board) for (const c of row) if (c?.player === player) n++;
  return n;
}

