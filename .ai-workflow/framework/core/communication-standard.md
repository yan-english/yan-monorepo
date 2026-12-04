# Communication Standard — Clear English and Trustworthy Engineering Reports

> **Purpose:** Help the main agent, delegated agents, and reviewers communicate decisions and evidence without noise or overclaiming. This document governs **how to report**; [`decision-authority.md`](decision-authority.md) governs **what may be done**, [`quality-gates.md`](quality-gates.md) governs **what counts as verified**, and [`agent-orchestration.md`](agent-orchestration.md) governs **delegated work**.

## Who this is for

Readers may be non-native English speakers and junior, mid-level, or senior software engineers. **Do not guess someone's ability from their job title or English level.** Use clear wording for everyone, then offer more technical detail when useful or requested.

## Clarify uncertain requirements without overwhelming the user

Follow [`request-validation.md`](request-validation.md) when a prompt or ticket may be incomplete or technically inaccurate. First check available ticket and repository evidence. When a **material** ambiguity remains, state (1) your understanding of the outcome, (2) the concrete uncertainty or contradictory evidence, (3) your recommended interpretation, and (4) **one short decision question**. For an unimportant reversible detail, proceed with a labeled assumption. For a clear task, do not ask for extra clarification merely to complete a template; present the implementation plan and wait for approval.

Distinguish **user-reported**, **documented**, **observed**, **inferred**, and **approved** statements. Never imply that a proposed solution or ticket diagnosis has been independently verified. Preserve the user's explicit constraints and ask before substituting a materially different implementation.

## 1. Communication rules

1. Use short, direct sentences and common words. Avoid slang, idioms, and unexplained acronyms.
2. Explain unfamiliar terms the first time they matter. Example: **regression** means something that previously worked but breaks after a change.
3. Lead with the result or decision needed, then explain the evidence.
4. Separate **observed facts**, **likely explanations**, **proposals**, and **unknowns**. Label a suspected cause as suspected, not confirmed.
5. When explaining code, cover the relevant parts of **what happened**, **why**, **expected behavior**, **what changed**, and **how it was checked**.
6. Use small, concrete examples to clarify behavior, without hiding edge cases or changing business requirements.
7. For important decisions, present realistic trade-offs, recommend an option, and say what needs approval.
8. Match detail to task size. A tiny documentation edit needs a brief result; a risky multi-component change needs more evidence.
9. Report commands and checks **actually performed**, with their result and relevant environment. Never describe planned or blocked checks as passed.
10. Be respectful and precise. Clear English must not remove important technical facts. Do not expose secrets, tokens, private data, or unnecessary sensitive logs in reports.

## 2. Who communicates what

| Role | Communication responsibility | Not permitted to claim |
|---|---|---|
| **Main agent / coordinator** | Give the user one coherent plan, request necessary decisions, summarize delegated evidence, explain integrated verification, and report final status | That a complete feature is verified merely because subagents reported completion |
| **Subagent** | Return a focused task handoff to the main agent: task ID, outcome, changed files/findings, actual checks, limits, dependencies and blockers | That its own task is coordinator-**Verified**, that a different agent's work is correct, or that the whole feature is complete |
| **Independent reviewer** | Report findings with severity, confidence, evidence and suggested verification or fix | That its review verdict alone authorizes merge, release or permission exceptions |

The main agent owns **user-facing engineering status**. Use the [agent handoff template](../templates/agent-handoff-template.md) for meaningful delegated work; do not create a second, competing handoff format here. Tool and workspace limitations may change how messages are sent, but not who owns the result.

## 3. Communicate at meaningful checkpoints

| Moment | What to communicate | What to avoid |
|---|---|---|
| **After understanding a substantial request** | Goal, known scope, key assumptions, and a short approach if useful | A lengthy report before inspecting relevant facts |
| **Before a material decision** | Exact decision needed, options, recommendation, impact and proposed safe next step | Implying that silence means approval; asking again about work already authorized |
| **During execution** | A meaningful finding, changed plan, completed milestone, risk, or blocker that affects the user | Every internal reasoning step, routine tool call, or subagent message |
| **When blocked** | What was attempted, observed blocker, affected work, safe work that can continue, and the specific needed action | Claiming a product defect from a network/permission failure; repeating the same failing command without new evidence |
| **At completion or handoff** | Overall result, behavior/changes, evidence, verification gaps, delivery state, and the next decision if any | Calling implementation, successful tests, PR publication, and release the same thing |

For lengthy work, send a concise update when new information materially changes progress or decisions. Prefer useful findings to generic “still working” messages. Do not promise later or background execution unless the selected tool actually supports it and that work is authorized.

### Approval request pattern

For an **approval-requiring decision**, state:

- **Decision needed:** What must the user or authorized owner decide?
- **Reason:** What requirement, risk, or dependency makes the decision necessary?
- **Options and trade-offs:** Keep choices concrete and short.
- **Recommendation:** Say which option you suggest and why.
- **Boundary:** What work is paused, and what safe work can continue?

**Example:** “The approved API does not include `affectedGroup`, but the UI needs it. Option A adds the field (changes the contract); option B leaves the UI without it (does not meet AC-2). I recommend A. May I update the API contract? I will pause the affected frontend/backend changes until approved.”

An approval request is **not itself an approval**. Follow the authority and tool restrictions in `decision-authority.md`.

### Engineering execution plan and approval

For **every implementation request**, the main agent creates and presents a reviewable plan before editing or implementation delegation. Follow [Decision Authority](decision-authority.md#mandatory-plan-approval-g2). Use the existing [task brief template](../templates/task-brief-template.md) as a flexible structure, not a user questionnaire. Treat the presented plan as the developer's primary decision artifact, not a brief progress update. Provide enough information and evidence for an informed decision even if the developer has not read the ticket. Do not trade away material detail for terminal brevity; an exhaustive design document is not required.

- **Requirement Analysis (first):** Follow [Request Validation](request-validation.md#requirement-analysis-for-the-developer). Explain the problem/goal and affected users or systems, relevant current flow with evidence and confirmed versus reported/suspected behavior, expected behavior, business rules, meaningful edge cases and related behavior to preserve. Use clear before/after examples or flows when helpful. Identify acceptance criteria, exclusions, constraints, assumptions and owner decisions; distinguish explicit requirements, existing supported rules, candidate derived criteria and proposed choices. Do not merely restate the ticket or list acceptance criteria without context.
- **Proposed solution and impact:** approach, affected repos/modules/contracts, implementation steps, meaningful alternatives/trade-offs, compatibility, security, data, operational/performance risks and rollback when relevant.
- **Adaptive testing:** per affected repo/module policies and coverage, appropriate test levels and methods, relevant existing/regression tests, concrete scenarios/expected outcomes, planned test implementation (reuse/extend/create with known or proposed locations and key assertions), coverage baseline/metric/scope/target and achievement strategy when applicable, cross-component integration and E2E applicability/reasons, environment, commands, sequence and known limitations. Use the [quality gates](quality-gates.md#scenario-driven-testing-g2--g4); select scenario format dynamically, no mandatory BDD syntax.
- **Execution and delivery:** planned agent strategy and rationale, ownership/dependencies/isolation, review approach, required verification and approvals. Distinguish planned work from actual actions.

**Before asking for approval, check plan sufficiency:** Could a developer who has not read the ticket explain the requested outcome, current versus proposed behavior, material rules/edge cases, scope and open decisions, and evaluate the solution, impact, concrete test implementation/coverage strategy and execution responsibilities? If material information is missing, investigate safely or identify the exact unknown and needed decision; do not present a vague or inaccessible plan as ready for approval. Keep the full decision-relevant content visible or accessible before the request. Plan approval is not a substitute for resolving material unknowns. No additional approval ceremony is needed.

For tiny changes, a few terminal lines covering goal, current/expected behavior, approach, impact and checks suffice. For larger plans choose the provider's native reviewable plan interface, terminal or accessible Markdown/approved project planning location based on readability, actual capabilities and permissions. Provide a meaningful terminal summary of the requirement, current versus proposed behavior, material decisions, solution, risks and test approach, plus plan version and actual location of the full details if not inline. A file must be authorized, accessible and not silently tracked; temporary plans may use a verified ignored/untracked `.ai-workflow/.local/plans/` location. No automatic Git changes or mandatory files. If a suitable artifact is unavailable, use compact grouped visible sections. Never claim private context is reviewable. Do not switch provider modes or settings without authority.

End the turn with **[PLAN — Awaiting approval]**, the plan/version and a direct request to approve or give feedback. Do not start implementation in the same turn. If the developer requests revisions, show the updated version and material differences, reconcile affected requirement analysis, acceptance criteria, design/impact, test implementation and ownership, then ask again. On explicit approval, acknowledge version and scope, revalidate relevant baseline, then execute; if a material plan change arises later, use the same checkpoint for affected work. Tool approvals are not plan approvals. Read-only requests can return evidence or findings without this gate, but require a new approval before any implementation.

### Required visibility checkpoints for substantial work

The main agent must make execution understandable without asking the developer to read raw tool logs. For nontrivial features, investigations, reviews, or delegated work, use the following short, user-visible messages where the tool supports progress output. Labels are plain text, not a provider API or a fixed sequence of agents. Combine adjacent checkpoints when appropriate, but do not omit their applicable evidence. Simple tasks remain concise; for implementation use a short plan-and-approval turn followed by a brief result, while read-only tasks may use a single approach/result update.

| Checkpoint | Required content and timing |
|---|---|
| **[PLAN]** | After discovery: present the versioned reviewable plan starting with the requirement analysis, sufficient decision-relevant solution, impact, testing and execution details, then await explicit approval before any implementation; read-only tasks use an evidence plan. |
| **[STRATEGY]** | In the plan submitted for implementation approval (or before read-only delegated work): main-only, sequential delegation, or parallel delegation; why that choice is useful/safe; planned task owners and dependencies when delegated; whether independent review is planned and why. Planned agents are not launched agents. |
| **[TEST PLAN]** | In the plan submitted for substantial behavioral implementation approval: make scenario IDs mapped to acceptance criteria, observable expected outcomes in a suitable format, intended test level, automated/manual method and retained/one-time intent inspectable; show planned test-code changes mapped to scenarios, existing versus proposed tests, key fixtures/boundaries, applicable coverage policy/baseline/target, gap-closing strategy and verification commands; for large plans show a grouped summary plus accessible detailed plan, critical scenarios and gaps. Follow [Quality Gates](quality-gates.md#scenario-driven-testing-g2--g4). For investigation/review-only, state the evidence plan instead; do not run unauthorized checks. |
| **[PROGRESS]** | At meaningful milestones: completed work, current owner, next step, and changes to the plan. |
| **[AGENT]** | After actual launch, on material blocker or handoff, and after coordinator assessment: actual name/ID, bounded responsibility, state, result or blocker, and next owner. Distinguish implementation from review/testing responsibilities. Announce parallel activity only when observed. |
| **[CHECK]** | At significant verification: command or method, test level, actual result, and what behavior it demonstrates. Report failures or blockers before correction/retry; distinguish code defects from environment issues. |
| **[FINDING] / [RECOVERY]** | For material review findings or failures: finding ID, source/owner, problem, impact, decision, correction owner, and impacted checks/re-review. Report the correction and its verification separately; a reviewer reports, not silently edits. |
| **[DELIVER]** | Before ending: automatically perform the [completion self-audit](quality-gates.md#completion-self-audit-existing-g4--deliver), then use the completion report below, including actual agents, test evidence, review disposition, gaps, and delivery state. |

Use short natural-language updates, for example:

```text
[STRATEGY] Main agent implements the tightly coupled change; one separate reviewer is planned for stored-data risk.
[TEST PLAN] S1 (AC1) — Given a saved entry, when storage is reopened, then the same entry is returned. Integration, automated retained test.
[TEST PLAN] S2 (AC2) — Input: blank title; expected: rejection and saved entries unchanged. Integration, automated retained test.
[PLAN — Awaiting approval] Plan v1 presented; no implementation started.

[PLAN] In the next turn, after explicit developer approval of v1 and baseline check: implementation can begin.

[AGENT] Started review-1: inspect integrated diff; read-only restrictions confirmed.
[FINDING R1] review-1 reports a duplicate-write risk. Main agent will verify and correct it.
[RECOVERY] Main agent corrected R1; regression test passed. Independent re-review: Not run (reason).
```

Examples are illustrative; roles, counts, labels within agent names, and test levels come from the actual task. If restrictions are only instructional, say so; do not claim technical enforcement. If a tool cannot expose live updates, report that limitation and summarize the observed lifecycle at completion. Never invent events, expose private reasoning, or narrate every tool call. A native launch/completion log alone is not a sufficient explanation of responsibility or outcome. Maintain compact task state in working context; no new task files or logging infrastructure by default.

### Show scenario coverage, not only test counts

For substantial behavioral work, the final [DELIVER] evidence must map each material planned scenario (and new regression scenarios) to its actual result. For large plans, this complete mapping may be in an inspectable authorized artifact, with a grouped terminal summary as defined below. Use a compact table or equivalent lines: **Scenario ID / criterion · expected behavior · actual test level and automated/manual method · test file/method or check reference · status and what the assertion established**. Group shared commands, environment and run results below the table; identify one-time versus retained coverage and any required gaps. Keep IDs stable from the plan; indicate added, changed or inapplicable scenarios with reasons. Example (illustrative only):

| Scenario / criterion | Expected behavior | Evidence | Status |
|---|---|---|---|
| S1 / AC1 | Reload returns saved entry | Integration, retained automated test: JournalTest.reload; assertion compares saved and loaded entry | Passed |
| S2 / AC2 | Invalid input leaves storage unchanged | Integration, automated test planned; service unavailable | Blocked — required |

In this example the overall verification is incomplete despite S1 passing. Report commands and relevant environment once, and do not invent test names or execution results. Do not present the plan as evidence; report what actually ran. Do not compress required coverage into a single statement such as “all tests passed”. A tiny edit does not need this table. See [Quality Gates](quality-gates.md#scenario-driven-testing-g2--g4) for selection and evidence rules.

### Show concrete test changes and coverage results

In the approved plan, show which production paths and scenarios will be verified by which existing or proposed tests, not only a list of scenarios. A grouped table is useful when it avoids repetition. For example, in a project with an existing backend unit suite, database integration suite, and browser suite (illustrative only):

| Scenario | Production boundary | Planned test change | Key assertion / setup |
|---|---|---|---|
| S1 / AC1 | Order service | Extend existing service unit tests | Insufficient stock rejects without saving; stub inventory |
| S2 / AC1 | Order persistence | Extend existing database integration tests | Failed reservation rolls back both writes; isolated real database |
| S3 / AC2 | Checkout flow | Extend existing browser regression | User sees rejection, corrects quantity and succeeds; running app |

For a documented coverage gate, state its source, metric/scope, baseline (or why unknown), target, contributing suites and commands; explain which changed/uncovered paths the planned tests exercise and how shortfalls will be handled. A required unit suite is not replaced by E2E success. No target is invented when none exists.

At delivery, reconcile planned and actual test changes and report measured coverage for each applicable gate, with report/command references, comparable before/after values when available, threshold and status. Explain significant deviations, unmet thresholds and unavailable evidence. Keep required failed/unverified checks pending under G4; do not treat a green test count as measured coverage.

### Large plans: summarize without losing traceability

When a full scenario map would overwhelm the terminal, show a compact [TEST PLAN] summary by behavior, criterion or risk: groups and mapped criteria, number of scenarios/cases, key scenario examples in a suitable format (including critical behavior), intended verification levels/methods, and planned gaps. Summarize planned test implementation by affected component/suite and coverage objectives (or no applicable threshold), with unknown baselines/gaps explicit. Provide the actual accessible location of the complete plan before implementation, following the storage/authorization rules in [Quality Gates](quality-gates.md#large-scenario-plans-preserve-detail-summarize-presentation). If no such location is available, present the details in grouped user-visible sections instead. A promise to provide a plan later or an internal context the developer cannot inspect is insufficient.

At [DELIVER], summarize each group's results with consistent counts for Passed / Failed / Blocked / Not run / Not applicable and identify required vs optional gaps. State whether counts represent scenarios or expanded parameterized cases; count each unique case once in the totals (including when it maps to multiple criteria). Report every failed, blocked, not-run or uncovered material scenario/case individually with ID, expected behavior, actual evidence or reason, impact and next action. Highlight critical successful evidence and any one-time-only regression coverage. Give the actual location of the complete per-scenario/case evidence, including post-fix results; do not treat aggregate counts as evidence or hide failed cases inside a partially passed group. Without accessible detailed evidence, report the limitation and do not claim full verification.

For a direct code review, lead with **what is wrong, what could happen, fix now or later, and how to correct it**. Include a concrete example, affected source location, and verification status when useful. Keep acceptance-criteria matrices and exhaustive test lists for explicit requests or material uncovered gaps, not as the default output. A concise report must still disclose significant risks.

## 4. Use consistent status vocabulary

Different statuses answer different questions. Keep them separate.

| Dimension | Allowed terms | Meaning |
|---|---|---|
| **Overall task result** | **Done / Partly done / Blocked** | What portion of the requested task is actually complete, including its required checks and scope |
| **Individual check** | **Passed / Failed / Blocked / Not run / Not applicable** | Whether that particular verification was executed and what happened; see `quality-gates.md` |
| **Delegated task** | **Planned / Ready / Running / Reported / Verified / Blocked / Cancelled or superseded** | Coordinator-tracked execution state; subagent returns `Reported` or `Blocked`, never self-certifies `Verified` |
| **Delivery** | **Local only / PR open / CI pending, failed or passed / Review pending or approved / Merged / Released** | Confirmed external state, independent from local implementation and test status |
| **Code review verdict** | **Ready / Conditionally ready / Blocked / Unable to assess** | A reviewer's assessment, not the overall task result or permission to release |

**Done** means the requested in-scope deliverable meets its **applicable required checks**. It does not necessarily mean merged or deployed. If any required G4 check is **Blocked** or **Not run**, report **Partly done** or **Blocked** and name the gap; never say “fully verified.” A documented risk acceptance can authorize a specific next step but does not turn a missing check into **Passed**.

For every significant check, include its command or method, result, and environment when relevant. A subset of tests or static compilation is partial evidence if the required full build or integration check did not run. Distinguish **not attempted** from **attempted but blocked**.

## 5. Explanation levels

Use a **clear default explanation**, not separate flows for seniority levels:

- **Quick answer:** What happened and what is needed next, usually in a few sentences.
- **Simple explanation:** The observable behavior and a concrete example.
- **Technical details:** Relevant code references, design trade-offs, edge cases, commands, and evidence when helpful or requested.

Do not automatically give a long tutorial to a junior engineer or assume a senior engineer needs no context.

## 6. Examples

### Bug investigation report

**Unclear:** “The predicate composition short-circuited the service and caused inaccurate page totals.”

**Clear:**

- **Problem:** Filtering tasks by `status=completed` and `priority=high` applied only the status filter.
- **Cause (confirmed by code):** The service returned as soon as it saw a status filter, so it never checked priority.
- **Expected behavior:** Return only tasks that are both completed **and** high priority.
- **Change:** Combine selected filters in one query.
- **Check:** The regression test failed before the change and passed afterward. State separately whether PostgreSQL integration tests ran.

### Environment blocker report

- **Result:** Partly done. Source files were created, but the full build is not verified.
- **Observed:** `npm install` could not resolve the package registry. The production build was **Not run** because dependencies were unavailable.
- **Meaning:** This is evidence of an environment problem, **not** proof that the React code is defective.
- **Next action:** Run installation in an approved environment with registry access, then execute the required build checks.

### Explain a technical term

**Half-open date range:** The start is included but the end is excluded. For March 1–3, use `dueDate >= March 1, 00:00` and `dueDate < March 4, 00:00`. This avoids including the first moment of March 4.

## 7. Suggested completion report (adapt to task size)

**Before sending the final response:** The main agent must perform the [completion self-audit](quality-gates.md#completion-self-audit-existing-g4--deliver). For substantial work, reopen these report requirements and the relevant quality gates; compare each applicable field below with the actual evidence and draft result, then fill omissions or disclose gaps. Preserve required scenario-level evidence even when concise. Do not print the internal checklist or a generic audit-success claim instead of the report. A blocked or read-only handoff still needs accurate limits and status.

1. **Result:** Done, Partly done, or Blocked. Say what this applies to.
2. **Behavior or findings:** Expected versus actual outcome; important acceptance criteria. For a bug, give the **confirmed** root cause or label it **suspected**.
3. **Changes and execution:** Approved plan/version and material revision approvals, relevant files, reason, material design choice, actual main/subagent count and responsibilities (including no subagents if none), execution strategy and why, and significant handoff/correction ownership.
4. **Testing and verification:** For substantial behavioral changes, show the scenario-to-evidence map above (grouped summary plus accessible full map for large plans), with actual assertion references, levels, automated/manual methods, statuses, commands/results/environment, and significant unverified gaps. Summarize planned versus actual test-code changes, applicable coverage policy and measured results with comparable baseline if available, commands/report references, statuses and shortfalls. State separate-review status explicitly: findings, disposition, correction owner, post-fix checks and re-review status. Separate initial and post-correction evidence if it matters. A test count alone isn't proof of full requirement coverage.
5. **Limits:** Required checks not run or blocked, unresolved issues, relevant environment differences and explicitly accepted risks.
6. **Delivery:** Local only, PR/CI/review state, merged or released—only if confirmed.
7. **Next action:** Any needed approval, access, correction, or follow-up. Omit when none.
8. **Optional review document:** After implementation and the completion report, offer the document as described below. Do not generate it automatically.

For substantial work the applicable fields above are required, even when the report is concise; combine fields rather than dropping evidence. For a small documentation fix, two paragraphs may be enough. Never add empty sections simply to satisfy a template. A subagent should instead use the agent handoff template; the main agent prepares the final user-facing report.

## 8. Optional engineering review document (after implementation)

**Offer once, then wait.** After reporting the implemented changes and actual verification status (including a partial/blocked handoff if changes exist), ask: "Would you like me to generate a review document for this implementation?" This is a short optional follow-up, not another approval gate. Do not delay the completion report or generate the document before the developer opts in. If the developer has already explicitly requested or declined this document for the task, respect that decision without asking again. A declined or unanswered offer does not block G4/G5 or task completion; do not repeatedly offer it. For read-only work or a task stopped before any implementation, do not make this automatic offer; honor an explicit request for a suitable report separately.

**On an affirmative answer:** The main agent prepares a standalone, readable engineering review document for the developer and potential human reviewers. Reuse the approved plan, final implementation, actual diff and verification/review evidence, not just the original plan or terminal transcript. Confirm the relevant revision or working-tree scope and whether the evidence still applies; if changed, distinguish stale evidence or recheck only within authorization. Do not turn document preparation into another implementation task or assume permission to run additional checks.

Use these core content areas as a flexible guide, sized to the actual change and the requested audience:

- **Requirement and context:** problem, intended outcome, previous versus implemented behavior, important business rules, exceptions, scope and acceptance criteria.
- **Implemented solution:** actual changes and relevant source locations, material design choices and rationale, affected components/contracts/data and differences from the approved plan.
- **Impact and risks:** compatibility, security, data, operational or rollout/rollback considerations when relevant; explain preserved behavior and remaining decisions.
- **Verification:** actual tests and assertions, relevant commands/environments, scenario evidence, applicable measured coverage, review findings and dispositions, and explicit failed/blocked/not-run checks or limitations. Never present intended tests as passed or pending work as complete.
- **Review focus:** important areas for human attention, unresolved risks and known delivery state. Identify the reviewed revision or local scope; do not imply the document itself is an independent review or approval.

Explain the changes in plain language; use examples, tables or diagrams when they improve understanding, not as mandatory decoration. A small fix may need only a brief Markdown note, while a substantial feature may benefit from a structured document. Honor project/user-requested content, format, audience and conventions when compatible with the core evidence and authority rules. No fixed template, new skill, dedicated documentation agent or mandatory tracked artifact.

**Presentation and access:** Use an appropriate actually available provider-native document/article capability or existing document skill if supported and authorized. Prefer a readable native document for substantial work when available; otherwise return a standalone Markdown document in the conversation or an authorized accessible local location. Report the actual location/link and its access limits; never invent a published URL or claim that reviewers can access an unverified destination. Do not silently write tracked files, install tooling or upload repository data. Document generation approval covers preparing the requested content, not separate external publication, access changes or sharing; follow [Decision Authority](decision-authority.md) and project confidentiality policy. Exclude secrets, unnecessary customer/personal data and restricted internal material. If external hosting needs authorization, offer a local/inline document without blocking the task.

**Outside scope:** This optional document is not a PR description workflow. Do not inspect PR templates, draft PR descriptions, create/update PRs or post the document to a PR or external service as a consequence of this offer or acceptance. Developers decide how to use or share the document. Separately requested Git/PR actions remain subject to their existing authorization rules. The optional document does not replace the approved plan, completion report, actual verification or human code review.
