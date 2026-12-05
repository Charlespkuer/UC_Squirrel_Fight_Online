$tests = @(
  'tools/test-online-api.cjs',
  'tools/test-online-economy.cjs',
  'tools/test-online-swap.cjs',
  'tools/test-online-apprentice.cjs',
  'tools/test-online-api-surface.cjs',
  'tools/test-ssfight-render.cjs',
  'tools/test-state.cjs'
)
$allPass = $true
foreach ($t in $tests) {
  Write-Host "=== $t ==="
  $out = node $t 2>&1
  $code = $LASTEXITCODE
  $last = ($out | Select-Object -Last 5) -join "`n"
  Write-Host $last
  if ($code -ne 0) {
    Write-Host "FAIL (exit $code): $t"
    $allPass = $false
  } else {
    Write-Host "PASS: $t"
  }
}
if ($allPass) { Write-Host "`nALL TESTS PASSED" } else { Write-Host "`nSOME TESTS FAILED" }