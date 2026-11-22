# SDD ledger — plan: docs/superpowers/plans/2026-11-22-adsforge-fase-1.md

Spec: docs/superpowers/specs/2026-11-22-adsforge-design.md
Repo: C:\Users\gugao\projetos\adsforge (new repo, branch main — user approved building; no worktree: brand-new repo has nothing to isolate from)
Base commit: 1db6836

## Pre-flight scan

| Pair / task | Produces vs consumes | Finding |
|---|---|---|
| T1 self | scaffold into dir that already has docs/ and .gitignore | create-next-app may refuse non-empty dir |
| T2→T3 | requireMember, Role, members table | consistent |
| T2→T5 | `Connection` type used by addSystemUser | T2 never names a TS row type |
| T2 self | Step 5 needs a live Supabase project | none exists yet |
| T3 self | Step 5 manual check needs Supabase | none exists yet |
| T4→T5,T9 | graph, graphPaged, MetaError, encrypt/decrypt | consistent |
| T6→T7 | TextPreset, NamingPreset used in BulkConfig | T6 gives shapes but no exported names/file |
| T6→T7 | renderName used by expand | consistent |
| T7→T9,T10 | BulkConfig, expand, PlannedItem, toMinorUnits | consistent |
| T8→T9 | media, media_uploads | consistent |
| T9 self | tests need a db fake; plan names no db interface | gap |
| T10, T11 self | manual checks need Supabase + Meta app | none exists yet |

Rulings:
- Ruling: T1 scaffolds create-next-app in a temp subfolder and moves files in, merging .gitignore — keeps docs intact — cost if wrong: minor rework.
- Ruling: T2 adds `src/lib/db-types.ts` exporting row types (`Member`, `Connection`, `AdAccount`, `Page`, `Pixel`, `Media`, `Preset`, `BulkJob`, `BulkItem`) used by later tasks — plan gap — cost: rename churn.
- Ruling: T2 verifies migration + RLS with `@electric-sql/pglite` in a vitest test, stubbing `auth.users` and `auth.uid()`; live `supabase db push` deferred to T12 — no Supabase project yet — cost: stub differs slightly from real auth schema.
- Ruling: T6 exports `NamingPreset`, `TextPreset`, `TargetingPreset` from `src/lib/presets.ts` — plan gap.
- Ruling: T9 defines `WorkerDb` interface in `worker/db.ts` (Supabase implementation + in-memory fake for tests) — plan gap.
- Ruling: manual verifications needing Supabase/Meta (T3 S5, T10 S6, T11 S5) are deferred to after T12 when the user provides credentials; tasks complete on automated tests + build — cost: integration bugs found later.

## Progress
Task 1: dispatched (base 1db6836, implementer a3cb398db57e804b5, sonnet)
Task 1: review 1 — Needs fixes (.env.example not committed; `cn` npm package instead of clsx+tailwind-merge — promoted to Important by controller as supply-chain risk)
Task 1: minor (deferred): layout.tsx lang="en" + "Create Next App" title + default page.tsx — Task 3 replaces layout/app shell
Task 1: minor (deferred): README.md is create-next-app boilerplate; AGENTS.md committed
Task 1: minor (deferred): duplicate .gitignore entries
Task 1: fix round 1/5 (2 addressed, 0 open; commits c3276c5..b4e72ee)
Task 1: complete (commits 1db6836..b4e72ee, review clean)
Task 2: dispatched (base b4e72ee)
Task 2: review 1 — Needs fixes (dono can't update others' jobs; bulk_jobs read leak; connection delete cascades history [promoted]; activity_log insert lacks is_member [promoted]; no test output; server-only to deps)
Task 2: minor (deferred): bulk_items.job_id/parent_id not checked against job ownership
Task 2: minor (deferred): gestor can edit/delete anyone's media/folders/presets — confirm intent
Task 2: minor (deferred): requireMember sends authenticated non-member to /login — possible loop (check in Task 3)
Task 2: minor (deferred): search_path='' + qualified names stricter pattern
Task 2: minor (deferred): permissions test lacks canView('gestor','a1') true assertion
Task 1: minor (deferred): vitest.config.mts uses __dirname → Vite warning in test output; use import.meta.dirname
Task 2: fix round 1/5 (5 addressed, 2 open — AdAccount.connection_id type not nullable; CRLF whole-file churn; commits 3ecf406..8e1d44f)
Task 2: note for T5/T9: ad_accounts.connection_id may be NULL after a connection is deleted — sync/token lookup must handle it
Task 2: fix round 2/5 (2 addressed, 0 open; commits 8e1d44f..aafb6af) — Ruling: re-review done by controller via `git diff -w --ignore-cr-at-eol` (only .gitattributes + one-line type change) — fix too small for a seat — cost if wrong: final review catches it
Task 2: complete (commits b4e72ee..aafb6af, review clean)
Task 3: dispatched (base aafb6af)
Task 3: review 1 — Needs fixes (invite PKCE vs implicit link; no forbidden.tsx pt-BR; remover leaves auth user [promoted])
Task 3: minor (deferred): claim_first_dono/login not in activity_log; mudarPapel doesn't log old role
Task 3: minor (deferred): liberarContas delete+insert not atomic; allows assigning accounts to dono
Task 3: minor (deferred): ?erro= text reflected (escaped) on page; reivindicarDono ignores RPC errors
Task 3: minor (deferred): Equipe actions/invite untested (need Supabase)
Task 3: note for T12 DEPLOY: disable public signups in Supabase before owner's first login (else first stranger becomes dono); add /auth/confirm + /definir-senha to redirect allow-list; email templates use token_hash
Task 3: fix round 1/5 (3 addressed, 0 open; commits 23b13ab..6a0c902)
Task 3: minor (deferred): remover — if deleteUser fails after members delete, auth user remains (recoverable by retry)
Task 3: minor (deferred): /auth/confirm builds redirect from request.url — behind proxy could be internal host; consider env.APP_URL
Task 3: complete (commits aafb6af..6a0c902, review clean)
Task 4: dispatched (base 6a0c902)
Task 4: review 1 — Approved with 2 Important (POST retried on temporary → duplicates; paging.next host unchecked). Ruling: writes retry only rate_limit; worker (T9) must verify on Meta before retrying a temporary write — corrects my earlier ruling — cost: none
Task 4: minor (deferred): decrypt raw Node errors on malformed box; no page-cap test
Task 4: fix round 1/5 (3 addressed, 1 open — empty 2xx body now 'temporary'; commits 06d73ea..4791aa8)
Task 4: fix round 2/5 (1 addressed, 0 open; commits 4791aa8..72aa984) — Ruling: re-review by controller reading the 10-line diff — cost if wrong: final review
Task 4: complete (commits 6a0c902..72aa984, review clean)
Task 5: dispatched (base 72aa984)
Task 5: review 1 — Needs fixes (OAuth callback sync not logged; system-user first-sync failure silent; appsecret_proof promoted)
Task 5: minor (deferred): client_secret in query string on code exchange — never log URLs
Task 5: minor (deferred): system-user Reconectar with a different system user on same BM creates a second connection
Task 5: minor (deferred): removing a connection cascades businesses/pages (re-sync restores)
Task 5: minor (deferred): markMissing `not in` list may exceed URL length with hundreds of accounts
Task 5: minor (deferred): pixel listing sequential per account
Task 5: fix round 1/5 (3 addressed, 0 open; commits c0aef12..49b30d3)
Task 5: complete (commits 72aa984..49b30d3, review clean)
Task 6: dispatched (base 49b30d3)
Task 6: review 1 — Needs fixes ({data} timezone; grapheme split; Buffer in client bundle; kind enum in redirects [included])
Task 6: minor (deferred): BM column shows all BMs of the connection (no ad_account→business link); businesses/pages readable by all members
Task 6: minor (deferred): editarConta swallows validation/db errors; nonexistent id logs ok
Task 6: minor (deferred): text preset arrays may be empty, cta free text; filters use <a> not next/link; no "indefinida" chip
Task 6: fix round 1/5 (4 addressed, 0 open; commits d347646..deb96de) — Ruling: re-review by controller reading naming.ts diff (Intl tz + Segmenter + TextEncoder) — cost if wrong: final review
Task 6: complete (commits 49b30d3..deb96de, review clean)
Task 7: dispatched (base deb96de)
Task 7: review 1 — Needs fixes (ABO lacks is_adset_budget_sharing_enabled [Critical]; bid_amount/roas on ad sets — Ruling corrected: bid_amount & bid_constraints always on ad sets, bid_strategy with budget; unbounded counts; empty url + unique creatives + targeting clone [promoted])
Task 7: minor (deferred): budgetPerAccount float noise — round when displaying (T10)
Task 7: minor (deferred): missing timezone silently defaults to America/Sao_Paulo
Task 7: minor (deferred): schedule end>start not validated; check ZERO_DECIMAL list vs Meta currency offsets (e.g. CRC)
Task 7: minor (deferred): custom audiences in shared targeting preset would break across accounts
Task 7: fix round 1/5 (6 addressed, 0 open; commits 4539622..7f433e5)
Task 7: minor (deferred): no test asserting LOWEST_COST_WITHOUT_CAP sends no bid fields
Task 7: complete (commits deb96de..7f433e5, review clean)
Task 8: dispatched (base 7f433e5)
Task 3/8 note for T12 DEPLOY: raise Supabase global upload limit (default 50MB) for videos
Task 8: review 1 — Needs fixes (finalize trusts client size/type; res.resume drains hostile bodies; delete order + name cap included)
Task 8: minor (deferred): iniciarUpload not logged; abandoned 'processing' rows never cleaned
Task 8: minor (deferred): http:// Drive links rejected; big Drive files (>100MB) get misleading message; 6to4/Teredo not blocked; no content sniffing on URL import
Task 8: minor (deferred): unverified — supabase-js Blob streaming and Supabase upload limits (check after T12)
Task 8: fix round 1/5 (3 addressed, 0 open; commits 7f794f6..9e373c4)
Task 8: minor (deferred): finalize failed-object remove not checked/logged; verifyStored mime exact-match relies on client contentType = row mime_type (verify live)
Task 8: complete (commits 7f433e5..9e373c4, review clean)
Task 9: dispatched (base 9e373c4, opus — core money path)
Task 9: review 1 — Needs fixes (fail() clears needs_check [Critical]; reclaimed run can still POST — ownership/heartbeat [Critical]; uncertain re-check too soon; per-account limit only in-process; video without picture [included])
Task 9: minor (deferred): temporary errors on creative/adimages/advideos retry without lookup (no spend)
Task 9: minor (deferred): bulk.concluir may log twice; lookup "already taken" only within same job
Task 9: minor (deferred): no base64 image size guard (~30MB Meta cap); second SIGINT doesn't force exit; no index for started_at predicate
Task 9: unverified live: filtering on {campaign}/adsets and {adset}/ads edges; asset_feed_spec requirements on v27
Task 9: fix round 1/5 (5 addressed, 1 new open — Graph write can wait >10min after heartbeat; commits 8f927e7..e33d041)
Task 9: minor (deferred): pglite limit test doesn't show stale running rows excluded; index on bulk_items(ad_account_id,status)
Task 9: note for T11: user "tentar de novo" must NOT reset needs_check
Task 9: fix round 2/5 (2 addressed, 0 open; commits e33d041..cdef12b)
Task 9: complete (commits 9e373c4..cdef12b, review clean)
Task 10: dispatched (base cdef12b)
Task 10: review 1 — Needs fixes (double-publish race + loser cleanup wipes winner [Critical]; preview checks/currency fallback/requireWriter return [included])
Task 10: minor (deferred): per-account page/IG/pixel ids not checked server-side against the account's connection
Task 10: minor (deferred): a crash mid-publish leaves job in 'publishing' — Fila should offer "voltar a rascunho" (T11)
Task 10: fix round 1/5 (2 addressed, 0 open; commits bb458f6..84d72a8)
Task 10: minor (deferred): config read before lock — concurrent saveDraft in tiny window overwritten
Task 10: Ruling: undo's deleteItems/revert swallow errors → if delete fails but revert succeeds, orphan items could be claimed after republish. Carried into T11: "voltar a rascunho" for stuck 'publishing' jobs deletes ALL items of the job first and reverts only if the delete succeeded; and runPublish's undo must revert only when deleteItems succeeded — cost: small T11 scope growth
Task 10: complete (commits cdef12b..84d72a8, review clean)
Task 11: dispatched (base 84d72a8)
Task 11: review 1 — Needs fixes (effective_status per level; deep copy >3 children — Ruling: refuse with pt-BR message, async batch deferred to phase 2; act() redirect swallowed; BRL currency fallback; level type check + pt-BR labels [included])
Task 11: minor (deferred): budget edits lack confirmation/sanity bound for large increases
Task 11: minor (deferred): approval-rate batch skips 50 ads if one id fails; temporary failure after cancel leaves item pending in canceled job
Task 11: minor (deferred): retry only resets visible accounts' items; back-to-draft vs very slow publishJob; Historico `"`/`.` in search breaks .or(); 0007 not in migration.test.ts
Task 11: fix rounds 1-2/5 (5 addressed; commits bdc451a..1226640); re-review flagged metadata.type legacy-name risk + duplicate guard fail-open → round 3 (Ruling: verify level by level-specific fields objective/campaign_id/adset_id instead of metadata.type — removes unverifiable dependency)
Task 11: minor (deferred): Histórico "Detalhe" shows raw JSON keys
Task 11: fix round 3/5 (2 addressed, 0 open; commits 1226640..7520b65) — Ruling: re-review by controller reading the manage.ts/actions.ts diff — cost if wrong: final review
Task 11: complete (commits 84d72a8..7520b65, review clean)
Task 12: dispatched (base 7520b65)
Task 12: complete (commits 7520b65..f85c94e) — Ruling: docs-only task reviewed inside the final whole-branch review instead of a separate seat — cost if wrong: a doc error found later
Final review: dispatched (opus, range 1db6836..f85c94e)
Final review: With fixes — 0 Critical, 6 Important (direct bulk_items writes; backToDraft RLS-blind check; member removal FK; FB Login for Business config_id; Railway draining + tsx dep; manual checks for Review Focus 1/2/5) + minors (CRC, fbIdsInJob global, adset field, grants note, IG perms)
Final review: Ruling: member removal → migration 0008 sets created_by/user_id FKs to on delete set null and adds activity_log.actor_name filled on insert — keeps history readable and allows re-invite — cost if wrong: author shows by name only
Final review: fix wave dispatched (base f85c94e)
Final fix wave: re-review — 7/7 addressed; 2 new Important (empty META_LOGIN_CONFIG_ID crashes startup; fbIdsTaken truncated at 1000 rows) + 1 minor (.env.example encoding)
Final review: Ruling: residual issues are tiny, load-bearing (startup crash / duplicate-protection) and in the fix wave's own diff → resumed the same fixer once for exactly these three, verified by controller diff read instead of a third review seat — cost if wrong: a regression in env parsing or the lookup dedupe
Final review: minor (deferred): Fila page reads items with .limit(1000) — big jobs show truncated lists
Final review: residual fixes verified by controller (a56aa7d); full suite 21 files/218 tests, tsc 0, build 0
