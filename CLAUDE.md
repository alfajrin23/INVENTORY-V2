# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

---

## 5. ABElektronik Inventory Permanent Rules (See also `AGENTS.md`)

Always follow these repository rules automatically without waiting for user reminders:

1. **Automatic In-App Android Update (No Uninstall):**
   - Keep `<AppUpdatePrompt />` mounted in `src/App.tsx`, checking immediately on fresh APK open/login (bypassing the 30-minute cooldown on startup) with session-only dismissal (`sessionStorage`) so the modal with release notes + `Update sekarang` button automatically re-appears on the next open/login until updated.
   - Every Android release MUST keep `applicationId = "com.abelektronik.inventory"`, increment `versionCode` & `versionName`, sign with the **exact same keystore certificate** (`SHA-256: 779bedb267c3fe50dc2e440e2fe6ee56988803fbb39c767f54c64ee1ade4139d`, never create a new keystore), include clear Indonesian release notes in `src/lib/release-notes.ts` & GitHub Release body, and update `public/app-update.json` on branch `feat/qris-dynamic-midtrans` immediately after the signed APK release asset is live (`HTTP 200`).
2. **Four Protected Invariants (Never Break):**
   - Never alter the White Cat login mascot (`public/white-cat-login-poses.png` & open/cover eyes in `src/components/auth-gate.tsx`).
   - Never alter receipt print / PDF animations & templates (`receipt-animation.ts`, `receipt-print-animation.ts`, `receipt-print-template.ts`, `pdf.ts`, `thermal-printer.ts`, `thermal-print-controller.tsx`).
   - Never alter core QRIS configuration, Edge Functions, GoPay listener, or core QRIS RPCs (`create_qris_payment_record`, `settle_qris_payment`, `confirm_qris_payment`) unless explicitly requested; failed/cancelled QRIS transactions (`fail_qris_payment`) must never enter Total Pendapatan QRIS.
   - `harga_modal` is optional (nullable) and **strictly private** — NEVER show it in cart, checkout, payment, receipt preview, thermal print, PDF receipt, Spotlight search, or cashier views.
3. **Git & Verification:**
   - Never commit `desain-mobile/`, `.apk`, or keystores. Run `npm run lint`, `npm run build`, `npm run test:db`, `npm run test:employee-access`, `npm run test:qris`, and relevant Playwright E2E tests before releasing.
