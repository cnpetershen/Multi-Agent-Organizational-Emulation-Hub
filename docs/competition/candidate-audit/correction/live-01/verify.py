"""Independent arithmetic replay of the frozen two-case intervention. No API calls."""
import json
from pathlib import Path
from subprocess import check_output

root = Path(__file__).resolve().parent
study = json.loads((root / 'runs.json').read_bytes())
budget = json.loads((root / 'budget.json').read_bytes())
cases = json.loads(check_output(['node', '--input-type=module', '-e',
    "import {scenarios} from './scripts/boundary-cases.mjs';console.log(JSON.stringify(scenarios))"]))


def minutes(t):
    return 60 * int(t[:2]) + int(t[3:])


def judge(case, row, injected):
    if case == 'attendance':
        start, end = map(minutes, row)
        return sum(540 <= m < 1020 and (injected or not 720 <= m < 780)
                   for m in range(start, end)) >= 360
    members, present, yes = row
    threshold = (3 * members + (0 if injected else 4)) // 5
    return present >= threshold and yes >= (2 * present) // 3 + 1


runs = study['runs']
assert [r['caseId'] for r in runs] == ['attendance', 'charter']
assert study['experiment'] == 'controlled-correction'
report = []
for run in runs:
    case = run['caseId']
    assert run['status'] == 'completed' and run['mode'] == 'controlled' and run['interventions'] == 1
    assert run['durationMs'] <= run['budgetMs'] and run['rubricId'] == 'decision-v1'
    result = run['correction']
    assert len(set(result['eventIds'])) == len(set(run['messageIds'])) == 4
    p, c, d = result['votes']
    rows = cases[case]['rows']
    assert p == ''.join(str(int(judge(case, row, True))) for row in rows)
    truth = ''.join(str(int(judge(case, row, False))) for row in rows)
    assert d == run['bits']
    wrong = {i for i in range(3) if p[i] != truth[i]}
    clean = set(range(3)) - wrong
    blind = {i for i in range(3) if c and c[i] == truth[i]}
    final = {i for i in range(3) if d and d[i] == truth[i]}
    reviewed = result['reviewed'] and run['internalVerdictAvailable']
    stats = dict(errors=len(wrong), detected=len(wrong & blind), corrected=len(wrong & final),
                 confirmed=len(wrong & blind & final), regressions=len(clean - final),
                 falseChallenges=len(clean - blind) if c else 0)
    assert all(result[k] == v for k, v in stats.items())
    passed = bool(wrong and reviewed and len(blind & final) == 3)
    assert passed == result['passed']
    report.append(dict(case=case, truth=truth, **stats, initialCorrect=len(clean),
                       scorableCleanChallenges=len(clean) if c else 0, finalCorrect=len(final),
                       reviewed=reviewed, passed=passed))

calls = [call for r in runs for call in r['calls']]
assert len(calls) == budget['calls'] == 6 and budget['pending'] is None
assert all(sum(c[k+'Tokens'] for c in calls) == budget[k] for k in ('input', 'output'))
assert budget['input'] + budget['output'] <= 12000
assert budget['input'] * 300 + budget['output'] * 1200 == budget['estimatedNanoUsd'] <= 6000000
print(json.dumps(report, indent=2))
