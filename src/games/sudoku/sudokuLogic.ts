import type { Difficulty } from '../../pages/SoloGameRouter';

export type SudokuBoard = (number | null)[][];

// Stop at two: puzzle generation only needs to distinguish unique from ambiguous.
export function countSolutions(grid: SudokuBoard): number {
  let target: [number, number] | null = null;
  let candidates: number[] = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    if (grid[r][c] !== null) continue;
    const possible = [1,2,3,4,5,6,7,8,9].filter(n => isValidPlacement(grid, r, c, n));
    if (!possible.length) return 0;
    if (!target || possible.length < candidates.length) { target = [r, c]; candidates = possible; }
  }
  if (!target) return 1;
  const [r, c] = target;
  let total = 0;
  for (const n of candidates) {
    grid[r][c] = n;
    total += countSolutions(grid);
    if (total >= 2) break;
  }
  grid[r][c] = null;
  return Math.min(total, 2);
}

function createEmptyGrid(): SudokuBoard {
  return Array.from({ length: 9 }, () => Array(9).fill(null));
}

function isValidPlacement(grid: SudokuBoard, row: number, col: number, num: number): boolean {
  for (let c = 0; c < 9; c++) if (grid[row][c] === num) return false;
  for (let r = 0; r < 9; r++) if (grid[r][col] === num) return false;
  const br = Math.floor(row / 3) * 3, bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r++) {
    for (let c = bc; c < bc + 3; c++) {
      if (grid[r][c] === num) return false;
    }
  }
  return true;
}

function solveSudoku(grid: SudokuBoard): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] !== null) continue;
      const nums = shuffle([1,2,3,4,5,6,7,8,9]);
      for (const n of nums) {
        if (isValidPlacement(grid, r, c, n)) {
          grid[r][c] = n;
          if (solveSudoku(grid)) return true;
          grid[r][c] = null;
        }
      }
      return false;
    }
  }
  return true;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function generatePuzzle(difficulty: Difficulty): { puzzle: SudokuBoard; solution: SudokuBoard } {
  const grid = createEmptyGrid();
  solveSudoku(grid);
  const solution = grid.map(row => [...row]) as SudokuBoard;

  // Remove cells based on difficulty
  const cellsToRemove = difficulty === 'easy' ? 35 : difficulty === 'medium' ? 45 : 55;
  const positions = shuffle(
    Array.from({ length: 81 }, (_, i) => [Math.floor(i / 9), i % 9] as [number, number])
  );

  let removed = 0;
  for (const [r, c] of positions) {
    if (removed >= cellsToRemove) break;
    const previous = grid[r][c];
    grid[r][c] = null;
    if (countSolutions(grid) === 1) removed++;
    else grid[r][c] = previous;
  }

  return { puzzle: grid, solution };
}


