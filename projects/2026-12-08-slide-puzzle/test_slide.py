import io
import json
import unittest
from contextlib import redirect_stdout, redirect_stderr

import slide


def run(*argv):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = slide.main(list(argv))
    return code, out.getvalue(), err.getvalue()


class ParseTests(unittest.TestCase):
    def test_slash_and_underscore(self):
        tiles, w, h = slide.parse_board("1 2 3/4 _ 6/7 5 8")
        self.assertEqual((w, h), (3, 3))
        self.assertEqual(tiles, (1, 2, 3, 4, 0, 6, 7, 5, 8))

    def test_newlines_commas_rectangular(self):
        tiles, w, h = slide.parse_board("1,2,3\n4,0,5\n")
        self.assertEqual((w, h, tiles), (3, 2, (1, 2, 3, 4, 0, 5)))

    def test_errors(self):
        for bad in ["", "1 2/3", "1 2/3 3", "1 2/x 0", "0 1 2 3"]:
            with self.assertRaises(slide.BoardError, msg=bad):
                slide.parse_board(bad)


class SolvabilityTests(unittest.TestCase):
    def test_odd_width(self):
        self.assertTrue(slide.is_solvable(slide.goal_of(3, 3), 3, 3))
        self.assertFalse(slide.is_solvable((2, 1, 3, 4, 5, 6, 7, 8, 0), 3, 3))

    def test_even_width(self):
        self.assertTrue(slide.is_solvable(slide.goal_of(4, 4), 4, 4))
        swapped = (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 0)  # Sam Loyd 14-15
        self.assertFalse(slide.is_solvable(swapped, 4, 4))

    def test_parity_matches_reachability_2x3(self):
        # BFS from goal reaches exactly the states the formula calls solvable
        from itertools import permutations
        reach, _ = set(), None
        start = slide.goal_of(3, 2)
        stack, reach = [start], {start}
        while stack:
            s = stack.pop()
            for _, n in slide.neighbors(s, 3, 2):
                if n not in reach:
                    reach.add(n)
                    stack.append(n)
        for p in permutations(range(6)):
            self.assertEqual(p in reach, slide.is_solvable(p, 3, 2), p)


class SolverTests(unittest.TestCase):
    def test_optimal_lengths_agree(self):
        for seed in range(6):
            s = slide.scramble(3, 3, 40, seed)
            lengths = set()
            for name, fn in slide.SOLVERS.items():
                moves, _ = fn(s, 3, 3)
                self.assertIsNotNone(moves, name)
                self.assertEqual(slide.apply_moves(s, 3, 3, moves), slide.goal_of(3, 3))
                lengths.add(len(moves))
            self.assertEqual(len(lengths), 1, f"seed {seed}: {lengths}")

    def test_heuristic_admissible(self):
        for seed in range(15):
            s = slide.scramble(3, 3, 30, seed)
            moves, _ = slide.solve_bfs(s, 3, 3)
            self.assertLessEqual(slide.heuristic(s, 3, 3), len(moves))

    def test_linear_conflict_counts(self):
        # 2 and 1 swapped in goal row: manhattan 2 + conflict 2
        self.assertEqual(slide.heuristic((2, 1, 3, 4, 5, 6, 7, 8, 0), 3, 3), 4)

    def test_15_puzzle_ida(self):
        s = slide.scramble(4, 4, 30, 7)
        moves, _ = slide.solve_ida(s, 4, 4)
        self.assertEqual(slide.apply_moves(s, 4, 4, moves), slide.goal_of(4, 4))

    def test_already_solved(self):
        moves, _ = slide.solve_astar(slide.goal_of(3, 3), 3, 3)
        self.assertEqual(moves, [])


class CliTests(unittest.TestCase):
    def test_solve_json(self):
        code, out, _ = run("1 2 3/4 0 6/7 5 8", "--json")
        data = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual((data["moves"], data["length"]), ("DR", 2))

    def test_unsolvable_exit_1(self):
        code, out, _ = run("2 1 3/4 5 6/7 8 0")
        self.assertEqual(code, 1)
        self.assertIn("solvable: no", out)

    def test_bad_input_exit_2(self):
        code, _, err = run("1 2/3 3")
        self.assertEqual(code, 2)
        self.assertIn("error:", err)

    def test_limit_exit_1(self):
        code, out, _ = run("8 6 7/2 5 4/3 0 1", "--limit", "10")
        self.assertEqual(code, 1)
        self.assertIn("no solution within limit", out)

    def test_show(self):
        code, out, _ = run("1 2 3/4 5 6/7 0 8", "--show")
        self.assertEqual(code, 0)
        self.assertIn("1. R", out)


if __name__ == "__main__":
    unittest.main()
