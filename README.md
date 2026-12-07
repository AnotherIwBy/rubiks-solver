# Rubik's Cube Solver — make.fun bounty entry

A two-phase (Kociemba) 3x3x3 solver in a single TypeScript file, written from
scratch for make.fun's "Build the best Rubik's Cube solver" bounty. It is
tuned for **short** solutions, because the scoring rewards brevity:
`200 + 800 * min(1, par / moves)^2` per cube, par 14–16.

## How it runs

The program is `main.ts` at the repository root, run with Node 22
(`node main.ts`). No dependencies, nothing to install.

- Input: one directory per instance under the input dir, each holding
  `cube.txt` — a 54-letter facelet string in Kociemba's order
  (faces U, R, F, D, L, B).
- Output: for every instance `<id>` it writes `<output>/<id>/solution.txt`
  with the solution as whitespace-separated moves in the half-turn metric
  (`U`, `U2`, `U'`, ...), creating the directories itself.
- The input/output directories come from the environment variables
  `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR`, defaulting to `/input` and
  `/output`.

Local run on the kit's practice set:

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How it works

- Cubie model (corners/edges with orientation) and the standard two-phase
  coordinates: phase 1 solves twist, flip and slice into the subgroup
  `<U, D, R2, F2, L2, B2>`; phase 2 solves the remaining permutations
  inside that subgroup.
- Pruning tables are breadth-first distance tables built at startup:
  (slice, twist), (slice, flip) and (twist, flip) for phase 1;
  (slicePerm, cornerPerm) and (slicePerm, edgePerm) for phase 2.
- Instead of stopping at the first solution, the search enumerates phase-1
  solutions in increasing length (up to a small delta past the lower bound),
  solves phase 2 optimally for each, and keeps the shortest total.
- The whole search runs on **six views** of the cube: the three two-phase
  axes (the input conjugated by whole-cube rotations, built from facelet
  3D coordinates) × the cube and its inverse. The best solution over all
  views wins; adjacent same-face turns are merged before output.
- **Deterministic**: fixed move order, fixed iteration order, and all
  limits are node budgets (counters), never wall-clock — two runs on the
  same input write byte-identical output, well inside the 60 s / 10-cube
  budget (about 10 s including table generation on a typical core).

## Results

On the kit's practice set: average solution length **19.1** (house
baseline, cubejs first-solution: 21.4), estimated score ≈ **701k** of
1,000k (baseline ≈ 596k). On generated sets from the same distribution:
average ≈ **18.3–18.5**. See `TEST_RESULTS.md` for the full evidence.

## License

MIT — see `LICENSE`.
