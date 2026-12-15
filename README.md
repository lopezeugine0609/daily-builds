# daily-builds

A new small project every day: Python/JS utilities, CLI tools, and algorithms.
Each project lives in `projects/YYYY-MM-DD-name/` with its own README and tests.

## Projects

| Date | Project | Language | Description |
|------|---------|----------|-------------|
| 2026-10-06 | [cron-next](projects/2026-10-06-cron-next/) | Python | Parse 5-field cron expressions and list the next run times |
| 2026-10-07 | [json-diff](projects/2026-10-07-json-diff/) | JavaScript | Structural diff of two JSON files as JSON paths, with ignore and numeric tolerance |
| 2026-10-08 | [bloom-filter](projects/2026-10-08-bloom-filter/) | Python | Bloom filter with optimal sizing, double hashing, union, JSON persistence, and a CLI |
| 2026-10-10 | [sudoku-solver](projects/2026-10-10-sudoku-solver/) | JavaScript | Sudoku solver with bitmask constraint propagation, MRV backtracking, and uniqueness check |
| 2026-10-13 | [semver-tool](projects/2026-10-13-semver-tool/) | Python | SemVer 2.0.0 parse/compare/sort/bump plus npm-style range matching (^, ~, x, hyphen, \|\|) |
| 2026-10-15 | [md-toc](projects/2026-10-15-md-toc/) | JavaScript | Markdown TOC generator with GitHub-compatible slugs, in-place marker injection, and a CI --check mode |
| 2026-10-16 | [myers-diff](projects/2026-10-16-myers-diff/) | Python | Myers O(ND) line diff from scratch with unified hunks, -U context, --stat, and color |
| 2026-10-17 | [env-check](projects/2026-10-17-env-check/) | JavaScript | Lint .env files and diff them against .env.example: missing/extra/duplicate/empty keys, quoting, CI exit codes |
| 2026-10-18 | [exact-calc](projects/2026-10-18-exact-calc/) | Python | Exact rational calculator: shunting-yard to RPN, Fraction math, functions, variables, exact sqrt |
| 2026-10-19 | [dupe-find](projects/2026-10-19-dupe-find/) | JavaScript | Find duplicate files via size, 4 KiB prefix hash, then full SHA-256; reclaimable-space report, JSON, CI exit codes |
| 2026-10-20 | [huffman](projects/2026-10-20-huffman/) | Python | Canonical Huffman coder: compress/decompress files, code table vs. Shannon entropy, corruption checks |
| 2026-10-21 | [cidr-calc](projects/2026-10-21-cidr-calc/) | JavaScript | IPv4 subnet calculator: info, contains (exit codes), split, and minimal CIDR summarize of ranges |
| 2026-10-22 | [topo-sort](projects/2026-10-22-topo-sort/) | Python | Dependency sorter: Kahn topological order, parallel levels, target closure, cycle path reporting |
| 2026-10-23 | [countdown-solver](projects/2026-10-23-countdown-solver/) | JavaScript | Countdown numbers-game solver: fewest-ops exact answer or closest, deduplicated --all solutions, JSON, exit codes |
| 2026-10-25 | [csv-peek](projects/2026-10-25-csv-peek/) | Python | CSV previewer and profiler: sniffed delimiter, aligned table, per-column type inference, nulls/distinct/min/max/mean/top, JSON |
| 2026-10-26 | [template-engine](projects/2026-10-26-template-engine/) | JavaScript | Zero-dependency template engine supporting variables, dot notation, custom filters, conditionals, and loops |
| 2026-10-29 | [bk-tree](projects/2026-10-29-bk-tree/) | Python | BK-tree fuzzy word lookup: Levenshtein with early exit, triangle-inequality pruning, did-you-mean CLI, JSON, exit codes |
| 2026-10-30 | [jwt-inspect](projects/2026-10-30-jwt-inspect/) | JavaScript | Offline JWT debugger: decode header/payload, exp/nbf/iat status with leeway, HS256/384/512 verify and sign, JSON, exit codes |
| 2026-10-31 | [nonogram-solver](projects/2026-10-31-nonogram-solver/) | Python | Nonogram/Picross solver: DP line solver, row/col propagation, backtracking search, uniqueness check, JSON, exit codes |
| 2026-11-01 | [commit-lint](projects/2026-11-01-commit-lint/) | JavaScript | Conventional Commits linter: header/type/scope/subject/body/footer rules, BREAKING detection, git-range mode, hook-ready, JSON, exit codes |
| 2026-11-02 | [para-wrap](projects/2026-11-02-para-wrap/) | Python | Optimal paragraph wrapper: min-raggedness DP line breaking (Knuth-Plass core) vs greedy, justify/right/center, --compare scores, JSON |
| 2026-11-03 | [interval-tree](projects/2026-11-03-interval-tree/) | JavaScript | Treap-balanced augmented interval tree: O(log n + k) stab/overlap queries, delete, merge, gaps, stats CLI, JSON, exit codes |
| 2026-11-04 | [cache-sim](projects/2026-11-04-cache-sim/) | Python | Cache replacement simulator: LRU, FIFO, LFU and Belady OPT hit rates over an access trace, capacity sweep, JSON |
| 2026-11-05 | [radix-router](projects/2026-11-05-radix-router/) | JavaScript | Radix tree HTTP router with static, parametric (:param), and wildcard (*wild) segments, conflict detection, and introspection |
| 2026-11-06 | [md-table](projects/2026-11-06-md-table/) | Python | Markdown table formatter, aligner, sorter, and validator with CLI |
| 2026-11-08 | [unit-convert](projects/2026-11-08-unit-convert/) | Python | Exact unit converter with dimensional analysis: compound units (km/h, N*m), exact Fraction factors, temperatures, JSON, exit codes |
| 2026-11-10 | [gitignore-check](projects/2026-11-10-gitignore-check/) | JavaScript | Offline .gitignore evaluator: last-rule-wins, anchoring, **, dir-only, parent-dir rule, --walk, JSON, exit codes |
| 2026-11-12 | [log-cluster](projects/2026-11-12-log-cluster/) | Python | Log template clusterer: masks UUIDs, IPs, timestamps, hex, strings and numbers, ranks clusters with examples, JSON, exit codes |
| 2026-11-13 | [slug-rename](projects/2026-11-13-slug-rename/) | JavaScript | Batch-rename files to lowercase ASCII slugs: dry run by default, collision suffixes, journaled --apply with --undo |
| 2026-11-14 | [mst](projects/2026-11-14-mst-kruskal/) | Python | Minimum spanning tree via Kruskal (union-find) and Prim (heap) with exact fraction weights, --verify cross-check, forest mode, JSON, exit codes |
| 2026-11-20 | [truth-table](projects/2026-11-20-truth-table/) | JavaScript | Boolean logic workbench: expression parser, truth tables, tautology/contradiction check, equivalence counterexamples, Quine-McCluskey minimization, JSON, exit codes |
| 2026-11-21 | [skip-list](projects/2026-11-21-skip-list/) | Python | Indexable skip list ordered map: O(log n) get/set/delete, rank, k-th element, range, floor/ceiling, invariant checker, tower diagram CLI |
| 2026-11-23 | [hexdump](projects/2026-11-23-hexdump/) | JavaScript | xxd-style hex dumper: grouping, skip/length windows, squeeze, plain/C-array output, reverse mode (dump -> bytes), exit codes |
| 2026-11-24 | [dice-prob](projects/2026-11-24-dice-prob/) | Python | Exact dice probability calculator: NdS, keep/drop (kh/kl/dh/dl), Fudge, d%, sums; Fraction math, order-statistic DP, queries, histogram, JSON |
| 2026-11-25 | [epoch-conv](projects/2026-11-25-epoch-conv/) | JavaScript | Timestamp converter: epoch s/ms/us/ns auto-detect, ISO 8601 with offsets, relative (now-3h), --tz, --diff durations, BigInt ns precision, JSON, exit codes |
| 2026-11-26 | [grid-path](projects/2026-11-26-grid-path/) | Python | ASCII grid pathfinder: BFS, Dijkstra and A* with weighted terrain, 8-way moves without corner cutting, path render, algorithm comparison, JSON, exit codes |
| 2026-11-29 | [base-codec](projects/2026-11-29-base-codec/) | JavaScript | From-scratch base16/32/32hex/58/64/64url/ascii85 encoder-decoder: strict decoding with error positions, codec detection, stdin, JSON, exit codes |
| 2026-12-02 | [contfrac](projects/2026-12-02-contfrac/) | Python | Continued fraction toolkit: exact expansion and convergents, best rational approximation under a denominator cap, periodic sqrt(N) expansion, Pell equation solver, JSON, exit codes |
| 2026-12-03 | [bracket-check](projects/2026-12-03-bracket-check/) | JavaScript | Bracket balance checker with string/comment-aware lexers (C-family incl. JS template ${}, Python, shell), mismatch/unclosed/unterminated reports at line:col, JSON, exit codes |
| 2026-12-04 | [aho-corasick](projects/2026-12-04-aho-corasick/) | Python | Aho-Corasick multi-pattern search: trie + BFS failure/output links, one-pass overlapping matches, ignore-case, whole-word, leftmost-longest, counts, highlight, JSON, exit codes |
| 2026-12-05 | [changelog-gen](projects/2026-12-05-changelog-gen/) | JavaScript | Conventional Commits changelog generator: scopes, ! and BREAKING CHANGE footers, grouped Markdown, semver bump suggestion (pre-1.0 aware), --git/stdin/file input, JSON, --strict exit codes |
| 2026-12-08 | [slide-puzzle](projects/2026-12-08-slide-puzzle/) | Python | Sliding-tile puzzle solver (8/15/any WxH): parity solvability check, optimal A*/IDA*/BFS with Manhattan + linear-conflict heuristic, scrambler, step-by-step view, JSON, exit codes |
| 2026-12-09 | [hash-ring](projects/2026-12-09-hash-ring/) | JavaScript | Consistent hash ring: virtual nodes, weights, O(log V) binary-search lookup, distinct replica sets, distribution/ownership stats, key-movement vs naive mod-N on add/remove, JSON, exit codes |
| 2026-12-11 | [ws-fix](projects/2026-12-11-ws-fix/) | Python | Whitespace hygiene checker/fixer: mixed/CRLF line endings, trailing whitespace, final newline and EOF blank lines, UTF-8 BOM, tab/space indentation; binary skip, idempotent --fix, JSON, exit codes |
| 2026-12-12 | [lin-solve](projects/2026-12-12-lin-solve/) | JavaScript | Exact linear system solver: natural equation parsing (decimals, fractions, both sides), Gauss-Jordan over BigInt rationals, unique/parametric/inconsistent classification, decimals, JSON, exit codes |
| 2026-12-13 | [seg-tree](projects/2026-12-13-seg-tree/) | Python | Lazy-propagation segment tree: O(log n) range add, range assign, range sum/min/max, tag-composition explanation, command-script CLI, brute-force-verified tests, JSON, exit codes |
| 2026-12-14 | [glob-match](projects/2026-12-14-glob-match/) | JavaScript | Glob-to-regex compiler and path matcher: * ? ** globstar, classes/negation, nested {a,b} and {1..3} braces, escapes, dotfile rules, gitignore-style ordered !patterns, --walk/stdin, --regex/--expand, JSON, exit codes |
| 2026-12-15 | [factorize](projects/2026-12-15-factorize/) | Python | Integer factorizer: Miller-Rabin primality (deterministic < 3.3e24), Pollard-Brent rho, divisors/sigma/totient, perfect/squarefree flags, next/prev prime, 2^k±c input, JSON, exit codes |
