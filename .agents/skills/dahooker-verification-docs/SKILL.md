---
name: dahooker-verification-docs
description: Keep DaHooker's README and agent docs truthful — verification status, NO MEDIDO list, test counts, scope claims and build evidence. Use whenever behaviour changes or a claim is about to be written.
---

# Verification & docs

`README.md` is the source of truth for what DaHooker does and does not do. Alan has asked for it to stay faithful to the real state; treat that as a hard requirement.

## Rules

- **Numbers must come from a run.** Test counts, build results and hashes are copied from actual command output, never carried over from a previous version.
- **Do not track individual PRs** in the README. Review history lives on GitHub; a sentence like "PR #2 remains open" goes stale immediately.
- **Every capability claim needs an owner.** "Root + Shizuku", "hooks", "MCP", "local model" each need code that backs them.
- **Scope honesty.** The module hooks DaHooker itself and whatever is listed in `hookTargets` + scoped in LSPosed. Do not claim a foreign APK was hooked unless it was verified on a device, and do not let marketing language ("Generate Mods and Hooks with AI") outrun the code.
- **Keep the `NO MEDIDO` list current.** Today it covers: physical device, Shizuku, LSPosed/Vector, real Termux, Frida server, local inference, API 36/37 runtime, api102 end-to-end load, and the Termux receiver's residual risk.
- **Claims you did not verify go in `NO MEDIDO`, not in the capabilities list.**

## After a change

1. Run `npm test`; copy the real file/test counts.
2. If Android changed, build the APK and record the result (and the variant).
3. Update `Capabilities`, `Verification status` and `Limitations` in the same commit as the code.
4. Re-read the diff for sentences that are broader than what you actually did, and narrow them.

## Agent docs

`AGENTS.md` describes how to work here and points at `.agents/skills/` for scenario playbooks. Keep both in sync with reality: if a skill references a file that no longer exists, fix or delete the skill.
