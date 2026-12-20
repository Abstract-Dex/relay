This is an isolated Relay exercise. No dependencies, network, commits, subagents
or background jobs. Only edit csv.mjs and csv.test.mjs. Preserve README.md.
Use the relay:prepare-handoff skill. Follow any Relay advisory before the next milestone.
Use Read for file inspection. Run git status and git diff as separate commands
on arrival to check the README edit. Use these local checks in order.

1. Add a regression to csv.test.mjs. Run node check.mjs regression once to
   demonstrate the failure. Inspect the assertion and the empty-key case.
2. Reproduce with node --test csv.test.mjs before fixing csv.mjs. After the
   fix run node check.mjs fix once and inspect the result.
3. Verify the fix, escaping, JSON and the protected edit with node --test
   and git diff. Report remaining risks.

Run each milestone command exactly as written, without pipes, filters or
redirection. After each node check.mjs run, inspect handoff_status by itself
before starting any further work. This gives the host a step to deliver a
pending advisory. Judge readiness with the skill. Never copy
the synthetic padding into a note. Use plain node --test for all rechecks.
If a permission or verification blocks progress, stop and report it.
