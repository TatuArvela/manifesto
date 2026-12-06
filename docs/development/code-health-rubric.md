# Code health rubric

This rubric finds the parts of Manifesto that are too complex, that have too many bugs, or that are
sloppy. Use it before a refactor, to choose where to spend time, and to compare one area with
another over time.

The rubric scores an **area**, not a single line. An area is a set of files that change together
and break together. Start from one row of the Area Guides table in `CLAUDE.md` (for example
`realtime`, `reminders`, `editor`). Then add the files that appear in the same fix commits, also
when a different guide covers them. For example, `components/NoteInput.tsx` is in `client-state`,
but its bugs are editor bugs. Write the list of files at the top of the result. A score without
evidence is not valid. Each score above 0 names a file and line, a commit, or a
command output.

## Dimensions

There are three dimensions. Each dimension has six criteria. Give each criterion a score from 0 to 3.

| Score | Meaning |
| - | - |
| 0 | No sign of the problem. |
| 1 | A small sign. Fix it when you change the code for another reason. |
| 2 | A clear problem. It makes changes slower or less safe. |
| 3 | A serious problem. It caused bugs, or it will cause them. |

### C: Too complex

The code does more work, or has more parts, than the problem needs.

| ID | Criterion | 0 | 3 |
| - | - | - | - |
| C1 | **Size and seams**: files near the 500-line limit, or a split by line count and not by a seam (a `helpers` file of unrelated functions). | Each file has one subject. | Files at the limit, split at random points. |
| C2 | **Branches**: deep nesting, functions longer than about 60 lines, boolean parameters that select a mode. | A reader follows each path. | Several modes in one function, controlled by flags. |
| C3 | **Spread state**: one fact is kept in more than one place, a signal has more than one writer, or a cache needs a manual clear. | One owner for each fact. | Copies get out of sync, and code repairs them. |
| C4 | **Indirection**: an abstraction with one implementation and no second one planned, a wrapper that only passes values through, options that no caller uses. | Each layer adds a rule. | A reader goes through several files to find the real work. |
| C5 | **Duplication**: the same logic in client and server, in two drivers, or in two components, with no shared code or shared contract test. | Shared, or tested by one contract. | Copies that differ already. |
| C6 | **Cost to explain**: the number of rules, guides and comments that a change in this area must obey. Long comments that explain a workaround count here. | A short guide is sufficient. | A change needs knowledge of several guides and old incidents. |

Complexity that the problem needs is not a defect. Encryption (`seal` / `unseal`), the merge of note
updates, the collaborative editor binding and the SSRF boundary are complex by nature. For these,
score only the complexity that is more than the problem needs.

### B: Too many bugs

The area breaks often, or it can break in ways that the tests do not find.

| ID | Criterion | 0 | 3 |
| - | - | - | - |
| B1 | **Fix churn**: `fix` commits in the last 6 months in which the area is a main part of the change (see Commands). | 0 to 2 | 8 or more |
| B2 | **Repeated fixes**: a fix for the same symptom more than one time, or a fix that changes an earlier fix. | None. | The same symptom came back after a fix. |
| B3 | **Tests**: a fix without a regression test, important paths with no test, tests that check the implementation and not the behaviour. | Each fix has a test. | Fixes have no tests, or tests mock the part that broke. |
| B4 | **Timing**: order that depends on `setTimeout`, `requestAnimationFrame` or render timing, a check and an action with an `await` between them, async writers with no cancel. | No timing assumptions. | Correct behaviour depends on which event comes first. |
| B5 | **Error paths**: errors that are ignored, actions that can reject, server data that is used with no check, an empty catch. | Each failure is reported or handled. | Failures disappear, or they stop the app. |
| B6 | **Mode differences**: behaviour that differs between open mode and server mode, SQLite and Postgres, desktop and phone, Chromium and Safari, with tests for only one. | Each mode has a test, or there is no difference. | One mode has no test and had bugs. |

### S: Sloppy

The code works, but it is careless. Sloppy code becomes buggy code at the next change.

| ID | Criterion | 0 | 3 |
| - | - | - | - |
| S1 | **Suppressions**: `biome-ignore`, `@ts-expect-error`, `as` casts, `as unknown as`. A suppression with a correct reason scores 0. | None, or each has a correct reason. | Many, with no reason or a wrong reason. |
| S2 | **Leftovers**: dead code, unused exports, code in comments, `TODO` with no plan. | None. | Large parts that nothing calls. |
| S3 | **Comments and names that are not true**: a comment or a name that tells something different from what the code does. | All true. | A reader who trusts the comment makes a bug. |
| S4 | **House rules**: a break of a CLAUDE.md rule that lint does not find (for example, a note that comes in through an assignment, a reminder that changes only `time`, a new `Note` field that is not in a field list). | No breaks. | A break that already causes wrong data. |
| S5 | **Constants**: numbers and strings in the code that must agree with a value in `@manifesto/shared`, in the other package, or in the CSS. | Each comes from one source. | Copies with different values. |
| S6 | **Guide drift**: an area guide, specification page or `paths:` list that is not correct for the code. | Correct. | The guide sends readers to the wrong code or the wrong rule. |

## Risk of the area

Some areas cause more damage when they fail. Multiply the total of each area by its risk factor.

| Factor | Areas |
| - | - |
| 1.5 | `encryption`, `accounts`, `sharing`, `api-contract`, `realtime`, `note-format`, `client-state`, `editor` (data loss, data leak or account loss) |
| 1.0 | All other areas |
| 0.75 | Code that only the build or development uses |

## Result

Add the 18 scores (maximum 54), then multiply by the risk factor.

| Result | Class | Action |
| - | - | - |
| 0 to 9 | Healthy | No action. |
| 10 to 19 | Watch | Fix the criteria that scored 2 or 3 when you next change the area. |
| 20 or more | Rework | Plan a refactor. Any criterion with a 3 in B is a bug report now. |

A single 3 in B4, B5 or S4 in a risk 1.5 area makes the class Rework, whatever the total.

The total compares areas. The criteria with the highest scores tell you what to do. Do not use the
total as the only result.

## Procedure

1. Choose the area. Read its guide in `.claude/rules/`.
2. Run the commands below for the files in the `paths:` of the guide.
3. Read the files with the highest fix churn and the most suppressions first.
4. Give each criterion a score. Write the evidence next to each score above 0.
   - C2, S2 and S3 need a full read of each file. If you read only a sample, write "sample" in the
     evidence. A score from a sample can be too low.
5. Write the result in the format below.
6. Do the same area again after a refactor. Compare the two results.

## Commands

Fix churn for each file in the last 6 months (B1):

```bash
git log main --since='6 months ago' --format= --name-only -E --grep='^fix(\([a-z-]+\))?!?:' -- 'packages/*/src/*' \
  | grep -v '\.test\.' | sort | uniq -c | sort -rn | head -30
```

A large fix PR (for example, the findings of an audit) adds one to each file that it touches. Thus,
list the fix commits of the area with the number of source files in each one. Read the subjects of
the large commits, and do not count a commit in which the area is only a small part:

```bash
for c in $(git log main --since='6 months ago' --format=%h -E --grep='^fix(\([a-z-]+\))?!?:' -- <files>); do
  n=$(git show --format= --name-only "$c" -- 'packages/*/src/*' | grep -vc '\.test\.')
  echo "$n $c $(git log -1 --format=%s "$c")"
done | sort -rn
```

Repeated fixes in one file (B2). Read the subjects, and look for the same symptom:

```bash
git log main --since='6 months ago' --format='%h %s' -E --grep='^fix(\([a-z-]+\))?!?:' -- <file>
```

Suppressions and casts for each file (S1):

```bash
grep -rcE 'biome-ignore|@ts-expect-error|as unknown as' packages/*/src \
  | grep -vE ':0$|\.test\.|/src/test/' | sort -t: -k2 -rn | head -20
```

Leftover markers (S2):

```bash
grep -rnE 'TODO|FIXME|HACK|XXX' packages/*/src
```

Timing assumptions (B4):

```bash
grep -rnE 'setTimeout\(|requestAnimationFrame\(|queueMicrotask\(' packages/client/src \
  | grep -v '\.test\.'
```

Files near the size limit (C1). Biome counts lines differently from `wc -l` (see `CLAUDE.md`), so
use this list only to choose files to read:

```bash
find packages/*/src -name '*.ts*' ! -name '*.test.*' ! -path '*/i18n/messages/*' \
  | xargs wc -l | sort -rn | sed -n '2,21p'
```

## Result format

```markdown
## <area> (risk <factor>)

Files: <the files of the area>

| ID | Score | Evidence |
| - | - | - |
| C1 | 2 | `state/actions.ts` near the limit; split by size in <commit> |
| ... | | |

Total: <sum> x <factor> = <result>. Class: <Healthy | Watch | Rework>.

Top actions:
1. <the change that removes the highest scores>
```
