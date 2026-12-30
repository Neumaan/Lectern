## Summary

Show the change with the smallest useful diagram, tree or diff. Link the ticket or spec.

## Evidence

- **Before:** the failing test, output or screenshot
  **After:** the passing test, output or screenshot
- Tested commit and PR base
- Commands and results
- For `stage` to `main` only: `pnpm verify:local origin/main`, with the changed-file mutation score, surviving mutants reviewed and changed branch coverage
- How any moved or replaced tests preserve the prior assertions

### Not verified

List every check you did not run and anything you did not implement.

## Merge Danger

**Door:** one-way or two-way

**Blast Radius:** one word, then what could break
