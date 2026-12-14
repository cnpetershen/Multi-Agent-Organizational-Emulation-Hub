$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$report = [System.IO.Path]::GetTempFileName()
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    pnpm exec vitest run --reporter=dot --reporter=json "--outputFile.json=$report" `
        tests/unit/organization-control/authorization.test.ts `
        tests/unit/task-service.test.ts `
        tests/acceptance/runtime-health.test.ts `
        tests/integration/agent-plan-action-contract.test.ts `
        tests/unit/organization-control/intervention.test.ts `
        tests/integration/collaboration-handoff-chain.test.ts
    $testExit = $LASTEXITCODE
    $result = Get-Content -LiteralPath $report -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($null -eq $result -or $result.numTotalTests -eq 0) {
        throw 'Vitest did not produce an acceptance report.'
    }

    $assertions = @($result.testResults | ForEach-Object { $_.assertionResults })
    $allMeasured = $true
    foreach ($category in @('authorization', 'transition', 'binding', 'approval', 'trace')) {
        $cases = @($assertions | Where-Object { $_.title -like "``[intent:${category}``]*" })
        $passed = @($cases | Where-Object { $_.status -eq 'passed' }).Count
        Write-Host ("{0}: {1}/{2}" -f $category, $passed, $cases.Count)
        $cases | Where-Object { $_.status -ne 'passed' } | ForEach-Object {
            Write-Host ("  {0}: {1}" -f $_.status, $_.title)
        }
        if ($cases.Count -eq 0 -or $passed -ne $cases.Count) { $allMeasured = $false }
    }
    if ($testExit -ne 0 -or -not $result.success -or -not $allMeasured) {
        throw 'Intent control acceptance failed or has missing evidence.'
    }
}
finally {
    Pop-Location
    Remove-Item -LiteralPath $report
}
