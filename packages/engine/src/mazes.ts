/**
 * Each maze is written as its left half plus the centre column; the right half
 * is mirrored. `#` bank, `.` rice grain, `o` lotus, ` ` open water with nothing
 * in it, `-` the nest gate, `n` inside the nest, `P` where the koi starts.
 */
const HALVES: string[][] = [
  [
    "###########",
    "#.........#",
    "#.###.###.#",
    "#o###.###.#",
    "#..........",
    "#.###.#.###",
    "#.....#...#",
    "#####.###.#",
    "#####.#    ",
    "#####.# ##-",
    "     .  #nn",
    "#####.# ###",
    "#####.#    ",
    "#####.#.###",
    "#.........#",
    "#.###.###.#",
    "#o..#.....P",
    "###.#.#.###",
    "#.....#...#",
    "#.#######.#",
    "#..........",
    "###########",
  ],
  [
    "###########",
    "#o...#.....",
    "#.##.#.###.",
    "#.##.....#.",
    "#.####.#.#.",
    "#......#...",
    "###.##.##.#",
    "#...##.##.#",
    "#.####.    ",
    "#.##### ##-",
    " .      #nn",
    "#.##### ###",
    "#.####.    ",
    "#...##.####",
    "###.......#",
    "#...#.###.#",
    "#o#.#.....P",
    "#.#.###.###",
    "#.#.....#..",
    "#.###.###.#",
    "#..........",
    "###########",
  ],
  [
    "###########",
    "#...#......",
    "#.#.#.#.###",
    "#o#...#...#",
    "#.###.###.#",
    "#..........",
    "###.#.###.#",
    "#...#.###.#",
    "#.###..    ",
    "#.##### ##-",
    " ...    #nn",
    "###.### ###",
    "#...##.    ",
    "#.####.####",
    "#.......#..",
    "###.###.#.#",
    "#o........P",
    "#.###.#.###",
    "#...#.#...#",
    "###.#.###.#",
    "###........",
    "###########",
  ],
];

export const COLS = 21;
export const ROWS = 22;

export const MAZES: readonly (readonly string[])[] = HALVES.map((half) =>
  half.map((row) => row + [...row.slice(0, 10)].reverse().join("")),
);

export const KOI_START = { x: 10, y: 16 };
/** Water just above the nest gate, where turtles enter the canals. */
export const NEST_EXIT = { x: 10, y: 8 };
export const NEST_CENTRE = { x: 10, y: 10 };
export const TREAT_SPOT = { x: 10, y: 12 };
export const TUNNEL_ROW = 10;

export function mazeIndexForLevel(level: number): number {
  return (level - 1) % MAZES.length;
}
