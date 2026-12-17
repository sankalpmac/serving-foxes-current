# Roadmap

## Assistant follow-up actions
- [x] Add direct Call and open canonical follow-up actions to quick and typed follow-up results, preserving own-only Assistant access and explicit sending.
- [x] Signed-in 50-row overdue results open the four-channel journey in place. 150 Assistant tests pass; no calls or messages sent; preview build OK.

## Customer Support contact actions
- [x] Add connected Voiso Call, Twilio SMS with recorded consent, and explicit active-number WhatsApp selection. Durable private history, shared limits and opt-out rechecks retained; all 74 contacts unchanged, zero new outbound actions.
- [x] Signed-in Adnan contact: Call enabled, SMS blocked without consent and enabled with an unsent draft, WhatsApp number selector visible; desktop/mobile pass without errors. 40 Support, 14 Voiso and 22 SMS tests pass. Fixed non-phone verification senders blocking SMS inbox; live warning cleared. Actual calling/sending deliberately not exercised; preview only until published.

## Read-only Follow-up Assistant
- [x] Broadened Assistant-only dated follow-ups to every nonclosed outcome below 13 attempts, retained contact-stop exclusions and removed retry flags. All 112 focused tests passed; combined read filters accepted by the data service; desktop/mobile mock display and pagination verified. Actual counts remain unverified because this draft has no leads; no data writes or messages.
- [x] Add /assistant and approved-account navigation, SELECT-only RLS-scoped reads, live counts, 50-row keyset answers, keyword matching and copyable Playbook; no database or messaging changes.
- [ ] Verify populated signed-in UI against real follow-ups; blocked because this draft contains no auth accounts or leads, and this request prohibits database writes.
- [x] Passed date/intent/access tests, build checks and signed-out redirect; browser-only mock responses verified desktop/mobile tables, Show more, fallback and 12 Playbook Copy controls without creating data. Shared write-capable notices/header controls are omitted on /assistant; Admin contact-key exclusions fail closed if the bounded safety read cannot complete.

## Restore Support category wording
- [x] Display Live and Not onboarded instead of Customer and Onboarding lapsed; keep Pending and all stored statuses unchanged. Signed-in tabs verified at 31 / 6 / 37, all 74 contact fields unchanged; Support rule tests passed, no messages sent.

## One-off Customer Support pipeline import
- [x] Inserted all 74 supplied contacts (0 previously existing) with normalized contact keys and crm references, and exactly 74 contact_added audits; unchanged messaging/access behavior.
- [x] Re-import returned zero inserted rows and no extra audits. Read-only signed-in Support check verified all supplied fields and Customer 31 / Pending 37 / Onboarding lapsed 6, with Terminal delivered 0 / Not interested 0. Zero unread and null last-message fields; 28 existing safety tests passed, no messages sent.

## Resume parser and separate failed leads
- [x] Resume unchecked leads with database-leased workers and atomic progress; larger batches overloaded the parser, so reduced to two 10-row batches. Completion depends on external parser throughput and the workspace run limit.
- [ ] Complete the remaining 15,267 checks; saved total 12,525 (7,486 passed, 3,394 moved off members' lists). Blocked: the parser rejects our access key with "Sign in to use the lead parser", so the queue paused itself at 16:50 UTC and re-paused within a minute of a restart. Needs the current key in LEAD_PARSER_INGEST_TOKEN before it can resume.
- [x] Hide failed unprotected leads from operational lists and add an Admin-only Failed leads section without deleting records or history; keep full backups archive-inclusive.
- [x] Verified a real 50-row result commit, Admin list/details/page 2, exclusion from normal direct reads/search, member RPC denial and assigned-record access; user confirmed protected prospects stay visible. Ten rule tests passed.

## Download Business Suite
- [x] Delivered an inspected 899-file Business Suite source ZIP in the Business Suite Files collection; credentials scan and ZIP integrity passed. Live data and private credentials excluded; Files member initially pending.

## General email by business type
- [x] Add business-type choices and tailor General funding options from all 50 uploaded spreadsheet rows; preserve existing proposal, sender and approval handling.
- [x] Verified Construction, Hotel, Cafe, Restaurant and Manufacturing on a signed-in prospect, with proposal retained and no phone overflow; 27 tests passed, preview build OK. No emails sent; not published.

## General service email
- [x] Add General to the shared Service email choices with the supplied funding overview, personalised company/member details and existing proposal link at the bottom; preserve sender and approval safeguards.
- [x] Verified General on a real signed-in prospect: personalised subject, full letter, proposal at the bottom and no amount input; 26 email tests passed and preview build OK. No emails sent; not published.

## New contact and follow-up requests
- [x] Added explicit WhatsApp-number and email additions, plus saved additional-number selection without replacing the calling number. Temporary member saved/reopened contacts; selected an additional WhatsApp number; desktop and 390px phone layouts passed. No calls or messages sent.
- [ ] Parse and import all 2,077 rows of apollo-contacts-export_6.csv through the same verified import, skipping existing duplicates. Queued behind the first import with genuine parser-response checkpoints; waiting on external verification.
- [x] Retain started open conversations across missed calls, replies and completed/capped schedules; preserve dates and limits. Added member Record win / Close conversation controls without inventing calls. 83 focused tests and reversible backend checks passed; member browser save/read-back verified both terminal outcomes leave Follow-ups. Not published.

## Import Apollo Numbers export
- [x] Converted the uploaded 690-contact Apollo Numbers workbook without altering the source; 524 rows already had a phone, and the converted CSV retains all source fields plus explicit import columns.
- [ ] Verify eligible rows through the external Lead Parser and import only accepted, non-duplicate leads into one new CRM CSV; preserve existing leads, follow-ups, assignments and opt-outs. First attempt stopped before saving; long-running retry is verifying sequentially with existing-phone duplicates set to skip. Waiting on the external parser.
- [ ] Report accepted and excluded counts, provide the converted/excluded CSV files, and verify the new CRM CSV and lead counts.

## Validate CSV contacts through the external lead parser
- [ ] Connect the Render lead parser securely; blocked by login-required response and missing API instructions/access configuration. No contacts sent externally.
- [ ] Preview all CSV-tagged contacts once per canonical lead, preserving existing Follow-ups/Callback/Interested prospects, assignments, opt-outs and history; accept only verified phone types and Companies House Active results. Processing awaits parser access.
- [ ] Apply the reviewed CRM exclusions after the user selects hiding versus permanent deletion; any deletion retains existing confirmation safeguards. No records changed.

## Email bounce distinction
- [x] Verified 13 existing emails already recorded as bounce; corrected chart and prospect-history labels using saved classification. Signed-in DGI Study Trips shows Bounced in timeline and chart without Customer replied; 17 tests passed, build OK, no messages or database changes. Not published.

## Prospect follow-up journey tree
- [x] Add channel actions inside chart nodes to open the existing call, Service email, WhatsApp and SMS views. Signed-in Steven chart opens all four; Service email fields/approval notice and blocked SMS consent verified, phone dialog has no overflow. 47 tests pass and build OK; no messages, calls or saved records; not published.
- [x] Match the supplied branching chart with four expandable channel paths, recorded outputs and saved dates, opening one stage at a time through 13. Signed-in Oliver/Tony navigation, all four branches expanding/collapsing through 13, Steven's saved callback/WhatsApp/SMS dates and phone chart scrolling verified; 31 tests passed, build OK. No messages or schedule changes; not published.
- [x] Open one prospect at a time from Follow-ups, with previous/next selection and four channel branches showing recorded progress, service, outcome and saved next dates; retain existing visibility and sending rules.
- [x] Verified signed-in Danish prospect navigation (Oliver → Tony), four-channel Steven tree against existing saved Call/WhatsApp/SMS dates, and phone layout without overflow or page errors; 30 focused tests passed and build OK. No messages sent, no records changed; not published.

## Performance member names for Team Leader and HR
- [x] Place an explicit member-name dropdown above Performance for existing Admin, Team Leader and HR viewers; surface name-loading failures with Retry, preserving own-only ordinary members and private schedule permissions.
- [x] Signed-in Admin dropdown loaded 14 names and selected Danish's Performance; desktop/phone checked without overflow or page errors, and 26 role tests passed including Team Leader/HR selection access. Separate HR/Team Leader sessions not exercised; no callback eligibility or publication change requested.

## Match prospect callbacks in My Performance
- [x] Refresh canonical callback and detail queries after prospect saves; synchronise Performance's member selection with its Follow-ups selector. No changes to dates, ownership, service permissions or sending rules.
- [x] Verify populated Danish and Everyone lists (24 / 338 prospects), aligned Performance member, phone layout, and a temporary callback date save/read-back across details and card. Test prospect removed; 46 tests pass and build OK; nothing sent.
- [x] Add a member selector in Follow-ups for existing Admin/Team Leader viewers; members and HR retain their own-only access, private prospect schedules remain unchanged.
- [ ] Show saved callbacks without an assigned service in the prospect dropdown only after the user answers the callback-visibility question; existing service restriction is retained meanwhile.

## Restore contact editing for everyone
- [x] Restore contact editing for approved assigned members and existing managers, preserving lead privacy and opt-outs. Shared Prospects and Follow-ups editors, manager direct updates, save RPC and both contact/phone guards checked; background imports unchanged. Five tests pass; signed-in member saved/reopened phone and email on an isolated prospect with no page errors; temporary records removed. Build OK; not published.

## Database pressure and backend clarification
- [x] Check Cloud health, Tiny size, historical DiskIO alert, top-ten query costs, live representative plan and cost trade-offs. Current health metrics unavailable; repeated reachability failures prevent claiming recovery. Final report saved in Files; no optimization or runtime setting changed.
- [x] Latest clarification supersedes the separate-account request: keep the existing Lovable Cloud backend and identify whether templates/heavy stored data can reduce pressure. No external migration or connection change.
- [x] Confirm templates already occupy approximately 560 kB in the backend; company claims dominate the top-ten execution time. Mini cost trade-off shown; user declined resize, so Tiny remains unchanged.
- [x] Verify external connection: catalogue/docs confirm Cloud-enabled projects cannot use the external Connect flow or attach a second storage-only backend through that UI. Supplied new-backend-free-project connection steps; protected current data and connections. No migration started.
- [ ] Targeted company-check optimization awaits user approval; changing cadence needs freshness agreement, and full representative plans await stable backend access.

## Additional external backup only
- [x] Clarify that the separate Supabase destination is backup-only, not a new live backend; preserve Lovable Cloud, sign-in, existing data and automation. The External Supabase backend Connect flow is not needed for this goal.
- [ ] Establish the user's external backup destination and export/import or secure backup-copy access. No external copy is configured; creation/authorization of the destination remains with the user. Provide website link and desktop/mobile export steps; do not remove Cloud.

## Starting attendance screen
- [x] Replace the starting attendance rules list with the shared rotating Thought of the Day; clock-in and attendance enforcement unchanged. Isolated desktop/phone rendering verified with no bullets/overflow; 40 related tests pass and build OK. Live member session check is blocked by intermittent database access.

## Whole-card escalation clarification
- [x] Clarify whole-card transfer in the escalation dialog; existing guarded assignment and dated-lock confirmation retained.
- [x] Add assignment-trigger ownership updates for ongoing shared/email/WhatsApp/SMS schedules. Trigger presence verified; rollback database test passed for all four channels, old-owner removal/new-owner assignment, preserved date/note/consent/progress and original call/email history. No provider calls or committed test data; permanent regression script kept.
- [ ] Live escalation UI verification and generated type refresh await stable database access. Sign-in page remained unavailable before any UI test insert; types refresh repeatedly timed out. Trigger-only change adds no application-used data fields.

## Connected follow-up experience
- [x] Share grouped prospect/channel follow-ups with prospect history and eligible Performance drilldowns; their counts use the same data. Read-only team analytics and owner permissions remain unchanged.
- [x] Add follow-up quick access on every working page, search, history and date editing in the shared prospect panel; default to all follow-ups. Populated desktop/phone drawer, history and a saved date read-back across Follow-ups/Learning verified without messages.
- [x] Connect existing successful-update invalidations across follow-up views, including WhatsApp; 23 grouping, privacy, UK-date/count and refresh tests pass; build OK.
- [ ] Final Performance tile/Log call browser verification is blocked by intermittent database access. Residual-record check returned zero Connected follow-up verification prospects during whole-card escalation work.

## Weekly achievements
- [x] Latest change: replaced confirmed toggle with number-free progress bar, full at three customer confirmations per London day. Twenty-six tests pass; signed-in desktop/mobile bar verified, no numeric/toggle content or overflow, build OK.
- [x] Latest correction: removed weekly grid; restored the simple achievement-band layout with only Confirmed Full/Less and a single date picker. Interested/Onboarding numbers are hidden for everyone in this section, with no deals/funding cards. Desktop/mobile verified without overflow or page errors.
- [x] Initial four-week grid request superseded by the user's immediate correction; no weekly grid remains.
- [x] Store daily Interested 5 / Confirmed 2 / Onboarding 1 criteria; daily logged Interested counts stay behind the scenes and Onboarding storage is retained without visible editing.
- [x] Count new explicit customer confirmation replies on WhatsApp/Gmail email/SMS, deduplicated per prospect; no manual Confirmed entry or historical-reply backfill. Synthetic stored SMS confirmations produced Full, two entries read back in the database; test records removed and no messages sent.
- [x] Preserve old monthly records. Twenty-six pure/authenticated tests passed for criteria, database date bounds and confirmation wording; simple date selection verified and build OK. No publication or real customer send.

## Follow-ups scope and dates
- [x] Add an Admin-only My/Everyone toggle with assigned member names; preserve private member views and existing guarded reads. Signed-in Everyone shows 103 prospects versus 43 own prospects; dates, clear and return to My verified, no mobile overflow.
- [x] Add inclusive UK date-range filters, retaining whole prospects and channels; counts reflect matched dates and channels. Sixteen pure tests passed, including London DST and period bounds; build OK.
- [x] Default My Performance Follow-ups to all-time, with compact Daily/Weekly/Monthly selection and matching prospect counts. Populated own-view verified at 44 all-time / 1 daily / 1 weekly / 26 monthly with temporary dated prospect. Interested retention preserved; later wording was ambiguous and no answer reversed the existing rule.
- [x] Add Admin Escalate on the standalone Follow-ups list using existing reassignment permission, dated-follow-up lock and Admin override confirmation. Temporary prospect transferred through UI, absent from old owner and read back under new owner with date/outcome unchanged; test prospect/history removed, nothing sent. No permission or schema changes.

## Interested prospect retention correction
- [x] Include every Interested prospect in Follow-ups until a member logs a different outcome, preserving assignment privacy and opt-outs; missing dates appear in Needs attention, independent of replies and completed schedules.
- [x] Keep call/SMS limits and automation unchanged; align Performance follow-up lists/counts and eligible agent schedules. Sixteen tests passed including seven authenticated database tests; all 27 of the signed-in account’s Interested prospects read back in Follow-ups. Temporary undated/13-attempt/13-call prospect stayed visible with calling disabled, then disappeared after a changed logged outcome; test data removed, nothing sent.

## Daily after-login product reading
- [x] Show one Funding or Payment Terminals/POS product daily from 26 November 2026 to approved signed-in accounts, starting with YouLend then Teya; Energy stays paused.
- [x] Require 45 seconds of visible reading before continuing, once per account/day on this browser; pause while the higher-priority Growth Guarantee briefing is shown.
- [x] 13 tests passed. Signed-in check with tomorrow's browser date confirmed YouLend, loaded logo, disabled Continue for 45 seconds, successful continuation and no repeat after reload; today has no notice and desktop/mobile fit. Not published.

## Prospect name editing and SMS consent timing
- [x] Add a pencil above Follow-ups prospect names using the existing whole-record contact editor.
- [x] Save actual customer agreement time separately from the database recording time, with evidence and recorder history through the guarded consent RPC; historical unknown agreement times remain blank.
- [x] 14 tests passed; signed-in name save/read-back and mobile width verified. Temporary consent prospect saved/read back 24 Nov 14:35 UK with distinct recording time and blocked SMS state; temporary data removed. No messages sent.

## Grouped Follow-ups and SMS consent
- [x] Make approved WhatsApp service letters the member-facing default/selection, like Service email; legacy choices, workbook controls, engine enrolment and automated task previews are hidden from non-Admins. Backend sequences/history unchanged.
- [x] Show one prospect with all channel follow-ups together; count and page whole prospects, retaining all channels for a matched prospect.
- [x] Record SMS consent directly beside blocked SMS follow-ups via the existing guarded consent flow; refresh follow-ups after saving without sending or starting a sequence.
- [x] 35 tests passed. Signed-in Diksha list shows six prospects rather than thirteen channel rows, Astra once, and consent controls; a temporary called prospect saved/read back consent with the schedule still blocked, then was removed with its test history. Phone layout has no horizontal overflow. No customer messages sent; non-Admin selection guards tested with pure helpers, not a separate member login.

## Correct WhatsApp service letters
- [x] Show the full, paragraph-spaced funding WhatsApp draft without the proposal, using first-name/amount blanks and “message” rather than “email”; email remains unchanged.
- [x] Submit all five full paragraph-spaced service letters without proposal links, with first-name/amount variables and matching service/team: sf_business_funding_letter, sf_cash_flow_funding_letter, sf_payment_solutions_letter, sf_business_account_letter, sf_business_energy_letter. Meta accepted all five as PENDING on 25 November 2026; no customer messages sent.
- [x] All five replacement letters read back APPROVED on the outbound Serving Foxes WhatsApp account on 25 November 2026. Updated the shared selector and server mapping to first name + per-message amount for every service; pending letters stay unsendable and approval refreshes while open (provider cache up to five minutes).
- [x] 25 tests passed; signed-in Astra funding preview verified with paragraph spacing, £40,000, all five approved choices and no proposal link on desktop/phone. No customer message sent; actual delivery deliberately untested. Publish to update the live selector.
- [x] Revised funding WhatsApp draft closing line changed from "Reply STOP to opt out." to "Reply confirm to start your application." Draft only — not submitted to Meta; live approved templates unchanged and nothing sent.

## Visible service templates
- [x] Add the five live Meta-approved WhatsApp service templates to the shared selector with complete personalised previews; sending rechecks approval on the resolved number and uses existing safeguards.
- [x] Keep the complete Service email visible before the funding amount is entered, without allowing incomplete sends; retain approval.
- [x] 38 tests passed; signed-in Performance WhatsApp selection and full funding preview verified, plus Service email blank-amount blocking and £40,000 substitution on desktop/phone. No customer messages sent; actual delivery deliberately untested.

## Meta approval for all service WhatsApp templates
- [x] sf_funding_proposal (business funding, proposal PDF link) submitted and APPROVED by Meta (ID 1147645481576605).
- [x] All five service templates APPROVED by Meta (MARKETING, en_GB): sf_funding_proposal, sf_cash_flow_proposal (both carry the proposal PDF link), sf_payment_solutions, sf_business_account, sf_energy_service. Nothing sent; approval only.

## Service email subject and proposal link
- [x] Set the email subject from the service chosen in the Service email dropdown, shown in its own box and refreshed when the service changes.
- [x] Move the funding options proposal link out of the message body to the footer, after "Kind regards". Signed-in check on a temporary lead: subject followed the service (Business funding → Payment solutions → back) and the proposal is the last line after the footer URL. Five tests passed; temporary leads and all their history removed, no email sent.

## Publish support and connect Team Hub portal
- [x] Fresh backend security scan completed without active critical findings; publication requested and public endpoint verified at the custom domain: OPTIONS 204, missing-JWT POST 401, wildcard CORS on both. No messages sent; older deep/dependency scans remain stale.
- [ ] Connect the existing Serving Foxes Team Hub Customer Support portal. Blocked: this chat can only read that separate project's snapshot, not edit it; user must open Team Hub. Identified Edge Function, response-shape, assignment, source, history and template mismatches; exact handoff saved in SUPPORT_API.md. Suite pages/menus unchanged.

## Customer Support email assignments
- [x] Add Admin-managed contact email assignments; refuse email unless assigned to the sending support user, with removal/reassignment taking effect before dispatch. Existing Support role access remains Admin/Super Admin only.
- [x] 26 tests passed; signed-in Admin assigned/read back/removed a temporary contact, and the live endpoint refused unassigned and removed email permission. Added support_assign_email contract to SUPPORT_API.md. No Suite page changes, publication or messages sent; actual email delivery deliberately not tested.

## Customer Support backend for Team Hub
- [x] Add eight private support tables, seven services, Meta backfill/sync, guarded RPCs and inbound message updates.
- [x] Add cross-origin JWT-protected support-send with shared per-number WhatsApp/Gmail helpers and atomic rolling-minute reservations. Existing email history requires a matching Suite lead; unmatched contacts safely receive 409, no lead created.
- [x] Mask Super Admin in shared support and Suite message/lead-event attribution; preserve real support actors in private audit. No existing Super Admin rows in checked Suite actor histories.
- [x] 21 tests passed; signed-in Admin/Super Admin workflows and member isolation verified; 40 concurrent database reservations allowed exactly 30. Synthetic accepted-message persistence, duplicate rejection and opt-out block verified without provider sends. Exact contract: SUPPORT_API.md. No publication; live recipient delivery remains unverified.

## Growth Guarantee Scheme login notice
- [x] Limit the once-per-shift briefing to the first nine hours of an open shift; preserve the campaign week, Admin exclusion, five-minute reading time and Dashboard redirect. Eight timing tests passed; deployed database function definitions confirmed; signed-in Admin Learning page remains notice-free with no page errors. Member nine-hour boundary verified by helper tests, not a real nine-hour browser wait.
- [x] Updated request: show once per attendance shift for 24–30 November, then stop automatically; Admin never sees the notice but retains reports and notifications. Shift clock-in, repeat suppression within a shift, next-shift reset, early rejection and Dashboard redirect verified with a temporary member; 29 tests passed and temporary records removed.
- [x] Show the supplied scheme in plain, engaging text with official link at the top and gentle movement for all approved signed-in roles.
- [x] Keep the notice on screen; unlock Acknowledged only after five minutes, enforced by server time, and preserve progress through refreshes within a login. Real waits verified at 300.8 and 301.3 seconds; early acknowledgement rejected by the database.
- [x] Store each person's acknowledgement and show Admin per-person status, times and transactional in-app notifications. Member cannot access Admin report; duplicates do not re-notify. Signed-in desktop/phone checks and 34 tests passed; temporary test records/notifications/roles removed; no emails or customer sends.
- [x] Add the supplied Chancellor SME-finance announcement to the same briefing, with both source links at the top, one timer/acknowledgement and projected figures clearly distinguished; government article link verified.
- [x] After successful acknowledgement, take every role to Dashboard; verified URL transition and rendered Dashboard. The normal attendance gate remains unchanged.
- [x] Show the Learning card-machine pictures first and the sample energy bill last; order verified and Energy pause unchanged.

## Funding category dropdown
- [x] Add Business Loans, MCA, Invoice Finance and Asset Finance; classify all 15 Funding partners, with multiple categories and explicit broker/overdraft/payables distinctions.
- [x] All four dropdown options verified signed-in on desktop/phone, with correct provider lists and no overflow/page errors; 24 tests passed, including daily-selection preservation. Energy pause and payment details unchanged; no database changes or sends.

## Daily member learning
- [x] Show one Funding and one Payment Terminals/POS provider per London calendar day, starting 24 November with YouLend and Teya; retain full Admin directory. Each category cycles independently through its providers.
- [x] Hide Energy and the static multi-provider training cards from non-admin Learning while Energy approval is pending; preserve ZEXT PRO links and existing access.
- [x] Seventeen tests passed; a temporary signed-in member saw YouLend/Teya, then Capify/takepayments after simulated London midnight, no Energy/gallery, working filters and no phone overflow/page errors. Temporary attendance records removed; no migrations or sends. Date-derived rotation needs no scheduled job.

## Payment Terminals/POS learning guide
- [x] Rename Other; add MOTO, payment links, online and POS details for all 12 providers, including EVO Payments and Cardstream from the full 68-page PDF.
- [x] Categorise PCI DSS, authorisation, rental and debit/credit fees; distinguish PDF examples, the Teya Pro proposal, Lite device pricing, published tariffs and unknown quotes. No invented rates or provider website links.
- [x] Ten tests passed; signed-in verification confirms 12 service/pricing sections, Teya Pro/Lite pricing, Cardstream, precise-fee search, no provider links, no phone overflow or page errors. Preview build OK; no database changes or sends.

## SME product details without website links
- [x] Add Merchant Cash Advance (MCA) to 365 Finance, SAPI and YouLend while retaining their repayment details; MCA search shows exactly these three providers.
- [x] Remove Lloyds and all company website links from Learning; keep source references in data only.
- [x] Expand all 42 SME product summaries from official website research, refresh Teya/takepayments/ENGIE product pages and add the three supplied company logos.
- [x] Signed-in verification passed: 42 cards, Funding 15/Energy 17/Other 10, search/filters, no provider links or Lloyds, loaded logos and phone layout. 24 tests passed and preview build OK; no migrations or sends.

## Learning company directory
- [x] Include Cubefunder, Swishfund and Nationwide Finance with official website references.
- [x] Add all pictured companies: 16 Funding/banking, 17 Energy and 10 Other/card payment providers on Learning.
- [x] Verify SME product summaries against official websites, include reference links and distinguish current branding and Lloyds joining-soon status.
- [x] Signed-in desktop/phone verification passed for all 43 cards, filters, search and reference links; 23 role tests passed. Existing content and permissions retained; no migrations or sends.

## Learning product pictures
- [x] Add the uploaded Worldpay DX8000 picture as a fifth card with a matching training description.
- [x] Source real EDF, Teya, SumUp and comparison reference pictures; retain replacement public paths with CDN fallbacks.
- [x] Signed-in verification confirms all five images load and Worldpay enlargement works on desktop/phone with no page errors; 23 role tests pass. No migrations or sends.

## Learning page
- [x] Add /lms and Learning navigation for all roles with shared ZEXT PRO card and exact four product descriptions.
- [x] Add public image slots, missing-image placeholders and accessible enlargement dialogs; preserve attendance and all other features.
- [x] 23 role tests passed; signed-in Admin verified desktop/phone placeholders, safe new-tab links, image enlargement and keyboard dismissal with no page errors. Real images await upload; no migrations or sends.

## Optional rejection notes
- [x] Remove rejection note minimum and requirement; pass supplied notes to requester or report rejection alone. Preserve approver choices and send safeguards.
- [x] 60 tests pass; signed-in Admin rejected without a note, saved rejected status with null note and requester notification read back. Temporary verification data removed; no email sent, no migrations.

## Editable approver wording
- [x] Allow Admin/Team Leader final subject/body edits, validate before atomic claim, preserve member original wording and notify exact changes; requester credit unchanged.
- [x] 59 tests pass; signed-in Admin edited prefilled subject/body on desktop/phone without overflow, rejected temporary request and read back history/notification. Test request removed; no email sent or migrations. Actual approved delivery remains untested to avoid sending.

## Edited lead email approval
- [x] Add server-only requests, atomic review/cancel, shared send/log path and HR inbox notifications using existing tables; no migrations or build-time sends.
- [x] Add approver queue, compose status/cancel and user notification bell; preserve attendance and existing permissions.
- [x] 54 approval/rule tests pass; signed-in Admin queue and notification panel verified on desktop/phone without overflow or page errors; signed-out page redirects to sign-in. No request, approval or email created; real submission/review/delivery remain unverified to avoid notification sends.
- [ ] Instant bell updates need the existing notifications table enabled for live database updates; no migration was permitted, so the bell refreshes every 30 seconds meanwhile.

## Team Leader name and ZEXT PRO progress
- [x] Rename visible senior_consultant role wording to Team Leader throughout src; shared labels update badges, dropdowns and toasts. Internal identifiers and attendance unchanged. The unrelated Hiring job title example "Senior Sales Representative" is retained.
- [x] Show ZEXT PRO progress to Team Leader/HR/Admin only; retain learning link for everyone.
- [x] 59 targeted tests pass; signed-in Admin verified Team Leader Roles heading and Members dropdown plus retained Dashboard links. Preview build OK; no migrations, role changes, saved-template edits or sends. Team Leader account UI separately unverified because account sign-in permission is unavailable.

## HR original attendance correction
- [x] Restore HR clock-in gate, enabled shift/status controls and normal My Attendance; retain only own shift-time correction restriction with the requested tooltip. No add-shift picker exists on the team page.
- [x] Preserve Performance/Hiring/Analytics/team Attendance parity and ZEXT PRO; no database changes.
- [x] 38 tests pass; signed-in Admin retains ZEXT PRO, opens a saved member shift/status timeline and sees working correction control. Preview build OK, no attendance writes or sends.
- [ ] HR-specific live log-in/status checks blocked by unavailable account sign-in permission; enabled shift eligibility and self/other correction guards tested.

## HR read-only attendance and ZEXT PRO
- [x] Restore HR My Attendance access with visible disabled write controls; preserve gate exemption and team self-correction guards. Frontend only.
- [x] Add shared ZEXT PRO links/card to Dashboard and member landing page; progress link only Admin/HR.
- [x] 38 targeted tests pass; signed-in Admin sees both links, new-tab click verified, Dashboard/Follow-ups mobile cards fit without overflow, preview build OK. No migrations or sends.
- [x] Previous HR/member verification superseded by the original attendance correction below; account sign-in permission was unavailable.

## HR role frontend parity
- [x] Exempt HR from own attendance, remove its navigation, redirect direct access and guard self-corrections. No add/start-shift picker exists in the audited team Attendance page.
- [x] Open Performance monthly figures/targets and team/per-member daily targets. Hiring actions/configuration and Analytics period/filter/CSV exports already allow HR. Backups excluded; Admin panel, marketing, assignments, roles and database untouched.
- [x] Role guidance updated; 46 permission/attendance/performance tests passed; preview build OK. Requesting Admin's four pages and target/results dialogs verified without writes or runtime errors. HR-account verification unavailable because session approval could not be obtained. Voiso sync remains server-admin-only; private reaction sending remains Admin-only under the existing privacy rule, not broadened in this frontend-only change.

## Member follow-up channels and reply screening
- [x] Jim at JJL GROUNDWORKS (AYR) LTD. is in current Admin monthly contact review; all follow-ups stopped, assignment/history preserved, zero live runs/tasks and zero member reminders. Signed-in review row verified; no false customer opt-out recorded.
- [x] Admin → Members has independent inbound/outbound process selections; existing inbound pools preserved, private schedule rows/counts and process changes restricted to selected tracks. Save/reload/restore tested using a real member; desktop/mobile page overflow checked.
- [x] Every call after thirteen requires its own Admin approval without an invented reason requirement. Atomic Voiso reservations and database guards enforced; signed-in one-call approval saved/read back.
- [x] Automatic email reminders hidden; Gmail replies/bounces screened atomically, email-only stops rechecked before automatic sends, and only positive/amber replies appear in member queues. Existing explicit opt-outs still stop every channel.
- [x] Call approval independent of message progress; five-SMS cap retained and independently tested. WhatsApp behavior and sending safeguards preserved.
- [x] Existing WhatsApp history paged in chronological order; signed-in real chat and no-chat fallback checked without sending.
- [x] 96 targeted tests pass. Reversible database tests cover thirteen calls/one extra approval, negative/bounce stops, positive/amber visibility, SMS consent/five-message cap, selected process scope and member permission denials. Temporary verification data removed; original member settings restored; preview build OK. Nothing sent, no switches enabled or publication.

## Clearer upcoming follow-ups and Alexei review
- [x] Hide attempt numbers in Performance follow-up lists; retain contacts, call times, notes and backend thirteen-attempt tracking and stop safeguards.
- [x] Move only the assigned Alexei at PETROFF LTD to current Admin monthly contact review through the existing contact block; history and assignment preserved, with truthful Admin-instruction notes rather than claiming customer opt-out. Existing restrictive lead visibility hides stopped contacts from non-Admins; other Alexei record unchanged.
- [x] 66 tests passed including won-before-thirteen; signed-in Admin saw nine real follow-up contacts without attempt numbers and Alexei in current Monthly contact review. Upcoming is currently empty for this caller. Preview build OK; nothing sent, no switches changed or publication.

## Assigned-work dashboard reform
- [x] Give all approved roles Dashboard access; non-admin counts show only their own assigned leads, with no hiring/candidate/access-request overview. Other module access and landing pages unchanged.
- [x] Show own Follow-ups and Prospect follow-up schedule on Dashboard; rename visible Reminders labels to Follow-ups and keep Email Finder off Dashboard.
- [x] 46 tests pass, including own-only counts for Member/Senior/HR. Admin dashboard and Follow-ups link verified; Ankit's signed-in desktop/mobile dashboard shows 200 assigned leads with no workspace/hiring/access summaries, own queries and no overflow/page errors. His follow-up list is empty; Senior/HR separately browser-unverified. Preview build OK; no sends, shift/assignment changes or publication.

## Replacement Funding emails
- [x] Add curious, constructive, supportive open-ended closing questions to all 27 Energy/Funding templates and 39 follow-up email copies; preserve signatures, opt-out wording, sent history, attachments, switches and WhatsApp.
- [x] Replace thirteen Funding follow-ups in received order with the supplied messages and subjects 1–13, adjusting closing questions as requested; original Funding proposal retained. Existing template IDs and sent history unchanged.
- [x] Signed-in Admin saved/reloaded first and final Funding/Energy previews; all 27 saved subjects/bodies match, 20 existing email tests pass and preview build OK. Nothing sent. Email six retains the supplied industry, three requirements and business-objective blanks for personalisation before use.

## Energy footer image
- [x] Added the supplied Energy Ombudsman image beneath member/contact details in the template editor and send composer, including manual/test/unified Energy mail formatting with safe HTML, plain-text fallback and preserved attachments. Signed-in preview image loaded; 42 tests passed and preview build OK. No emails sent; actual recipient rendering not exercised; publication still required for the new image formatting.

## Replacement Energy emails
- [x] Replaced the existing shared Energy template in place and added twelve supplied emails in received order, excluding the repeated tenth email; updated thirteen Energy follow-up step messages and disabled six superseded generic email variants. Personal templates, Funding and all eleven existing sent records are unchanged.
- [x] Mapped customer/business/member fill-ins and Serving Foxes sign-off; signed-in editor shows thirteen templates and verified first/final previews. Seventeen email tests pass; automatic sending remains OFF and nothing sent. Saved content is in the shared database; no publication needed for the template data.

## Member reminders and cleaner sending
- [x] Show one email template at a time with editable draft and stored send history; manual emails complete matching stored tasks and advance pending Funding reminders.
- [x] Add private four-channel reminders in Performance and member sign-in using configured timing, stored tasks/runs and callback dates; manual SMS review claims only its selected consented due run.
- [x] Hide step counts, automatic-send and enrolment controls from prospect schedules and member lead panels; retain backend completion/reply/decline rules and explicit cross-channel opt-out guards.
- [x] Signed-in Admin checked real reminders, email selection/edit/cancel, selected Diksha's Performance and phone layout. Diksha's backend returns 42 reminders (7 calls, 29 email, 5 WhatsApp, 1 SMS), rejects another member, and sign-in lands on Reminders; her UI remains behind required attendance clock-in, no shift changed. Backend decline checks verified. 93 affected tests pass; preview build OK. No messages sent, enrolments or switches changed, or publication; actual sending not exercised.

## Template editor choices
- [x] Add template renaming and contact-role/service dropdowns in saved templates and the member selection editor; preserve inboxes, permissions and send history.
- [x] 27 tests pass; signed-in editor saved/reloaded both choices and renamed a temporary template, then deleted it. Selection editor rename saved/read back/restored; both choices updated the draft. No email sent; build OK, not published.

## Original caller credit
- [x] Sweep: fixed Performance overall called/connected/interested, matching bounded records and exports; backup caller reports; legacy marketing_analytics; inbound_analytics handled credit. Marketing caller cards now explicitly label previously called assigned leads. Read and retained correct paths: call logging/timeline caller IDs, daily targets/performance_interested_page, Voiso sync/voiso_attribute_calls, followups_done_by, Dashboard assignment queue, CSV source overview/detail/drilldown/export and csv_source_analytics, follow-up counts/work queues/analytics, inbound_call_logged/routing/first-call timer. Those queue/source measures intentionally follow current work, not caller credit. Signed-in Performance: Keshav 0/list empty, Diksha 2,651/list matches; 22 tests pass, build OK. Inbound/backend and backup paths code/test checked, not live browser-tested; no history/permission/setting changes, sends or publication.
- [x] Correct caller Analytics, exports and matching drilldowns using original call_logs caller IDs, not inherited outcomes; assignments/history unchanged. Signed-in monthly and all-time checks confirm Keshav, Priyanka, Kiran and Sibra have zero calls; Diksha's all-time card/list both show 2,651 leads. Nine tests pass, build OK, no customer sends; not published.

## Warm Flow access
- [x] Hide discovery totals from non-admins; Admin-selected access is enforced by shared navigation/page checks and restrictive database permissions.
- [x] Admin → Members switches saved/read back and restored; temporary member denied direct access/self-grant/private totals, granted member saw real company rows without totals, then grant and shift removed. 62 tests passed, build OK; nothing sent or published.

## Analytics call-count mismatch
- [x] Sweep code-read: Analytics/exports, CSV overview/detail, Performance/drilldowns/export, backups, Dashboard assignment queue, call logging, inbound first-call metrics, Follow-up Analytics and Voiso sync/attribution. Fixed ambiguous labels, daily export period filtering and analytics refresh after logging; remaining paths keep their separate recorded measures. Eighteen tests passed and signed-in Analytics reverified; other screens/background jobs code-read only. Existing histories and permissions unchanged.
- [x] Superseded by Original caller credit above: caller activity uses the person who logged the call, not the current assignee; global assigned-lead outcome totals remain a separate inventory measure.
- [x] Signed-in verification: Keshav shows 121 called leads in leaderboard, card, funnel and drill-down; Day shows 0 and All time 121. Seven regression tests pass, preview build OK, no page errors, no customer sends. Logged attempts remain separate; not published.

## Interested prospect counts
- [x] Keep Interested prospects available and align Outbound totals with the current dropdown filter; inbound eligibility, ownership and all-contact access unchanged.
- [x] Signed in as Diksha: Interested shows Outbound (4), four interested prospects and exactly four dropdown options; All contacts still shows Outbound (666). Twenty tests passed, preview build OK, no page errors and nothing sent.

## Member WhatsApp replies
- [x] Match the second screenshot's Reply box and Send message action for the approved assigned member after a customer reply in inbox and lead controls; retain contact guards and the 24-hour window.
- [x] Signed in as Diksha, opened the real Hyacinth conversation, typed/cleared a reply and verified Send message enables/disables accordingly, with no page errors. No customer message sent; lead dialog uses the tested shared permission rule but was not separately browser-checked.

## Outbound prospect dropdown
- [x] Verified 666 is Diksha's eligible called outbound contacts, not a phone number; dropdown defaults to all matching contacts without changing eligibility, ownership or sending.
- [x] All 666 loaded through bounded pages in the signed-in dropdown; selected the last contact and opened its timeline. No page errors; 19 tests passed and build OK. Nothing sent or activated.

## Separate inbound WhatsApp account
- [x] Inspect linked gateway credentials and mismatch guard; retain outbound connection and behaviour.
- [x] Add per-number WABA/secret references, inactive inbound phone ID, number-specific templates and read-only account health.
- [x] Extend the existing callback with direct Meta signature verification and number-scoped recovery; no registration, PIN, subscription or callback changes at Meta, no history import.
- [x] Verified signed-in Admin panel: inbound phone ID pre-filled, inactive toggle, missing credentials/account reported, no page errors; account isolation and existing safety tests passed. Inbound WABA ID 1071071934935136 read from existing connection metadata and saved; no account linked or provider settings changed.
- [ ] Live inbound readiness: user must save WHATSAPP_INBOUND_ACCESS_TOKEN through the editor secure form, grant system-user/app permissions, confirm app subscription and Serving Foxes display name. WABA ID is pre-filled. Publication and real callback verification await external setup; automation stays OFF. All 110 affected tests passed; no customer messages or template submissions.

## Classified inbound sources
- [ ] Connect Meta (three secrets + webhook) and the 07733824096 WhatsApp number; blocked on your Meta setup. Sending stays OFF.
- [x] Classify lemlist replies once, hide non-actionable replies, silently stop negative follow-ups and preserve visible reply traces.
- [x] Campaign/form process mappings, private inbound inbox, human labels/dismissal, ownership rules and OFF-by-default auto-start.
- [x] Signed Meta receiver, durable idempotent events, full lead retrieval/merge, explicit consent and safe TEST processing.
- [x] Verify classification, access, merge, signatures, consent and signed-in inbox/settings; configure credentials externally, send nothing.
- [x] Process/channel inbox filters, first WhatsApp templates/opt-in gates, multiple WhatsApp numbers and Not-on-WhatsApp handling.
- [x] Live-caller process pools, routing matrix, Call now queue, SLA reassignment/waiting state and inbound analytics; verify without sending.

## Process and inbound/outbound tracks
- [x] Add four processes, explicit inbox mappings, inbound provenance and safe ingestion stub; preserve legacy values and histories.
- [x] Separate editable inbound/outbound sequences, eligibility and process switching at the same step.
- [x] Unified four-channel prospect schedule, direction/process controls, contact history and Hub/Analytics filters.
- [x] Verify process isolation, eligibility, inbox blocking, consent and signed-in schedule; send nothing and keep automation off.

- [ ] Connect Meta lead source and verify live delivery after approved templates, per-process Gmail inboxes and legal details are configured; blocked by external setup, sending remains OFF.

## Overdue catch-up and shared clock
- [x] Overdue-first board, cleared-today metric and Admin caller-filtered task-capped catch-up preview/confirmation.
- [x] Completion-based current step and derived attempt mirror; enrolled-only backfill, no SMS double count.
- [x] Stage variants, stage WhatsApp mapping, delivery/consent visibility and follow-up email coverage.
- [x] Verify no-send catch-up, mirror rules, permissions and signed-in screens; automatic sending remains off and approved stage mappings require Admin configuration.

## Called-only follow-up scope
- [x] Enforce called eligibility at enrolment, task creation, sends and board/pipeline reads; preserve existing data.
- [x] Anchor new schedules to latest call, next working day and existing future follow-up dates.
- [x] Limit enrolment controls to called/follow-up selections and called lead panels, with Interested/Callback-first outcome filtering.
- [x] Verify database refusal and call-date rules; signed-in Called-view selection enrolled a synthetic called prospect and displayed 44 tasks with five SMS slots. Validation enrolment stopped, automatic sending OFF, nothing sent.

## Unified follow-up engine
- [x] Add product/cadence/template/enrolment/task/settings storage with lead-scoped permissions, reply stops, consent gates and insert-only backup support; no existing-lead backfill or build-time sends.
- [x] Implement London working-day scheduling, atomic reservations/daily caps including existing sends, manual sends and an OFF-by-default five-minute dispatcher using existing Gmail, WhatsApp and Twilio paths.
- [x] Add Follow-Up Hub, bulk enrolment, lead progress, overdue rescheduling, Admin settings/templates and Analytics.
- [x] Seed three product cadences and safe starter variants; copy existing Funding templates without changing originals.
- [x] Test cadence, stops, five SMS steps, uniqueness, sending-OFF and signed-in screens; UI enrolment retained amount and created 44 unique tasks across all 13 steps without provider calls. Synthetic validation history retained stopped.
- [x] User selected all 13 steps: use separate engine progress without consuming or changing the legacy combined attempt counter.
- [ ] Enable live unified sending only after Admin configures legal details, inboxes, approved WhatsApp names/parameters, consent and optional booking link; automatic sending OFF, publication and real delivery verification not performed by this build.

- [x] Redistribute 67 eligible Interested/Callback prospects from deactivated/blocked members evenly to six approved Team members (11–12 each), excluding Admin/HR/Senior and opted-out prospects; assignment history recorded and zero eligible inactive assignments remain.
- [x] Move all 67 just-redistributed follow-ups to Diksha instead; database readback confirms all 67 assigned to her, with other members' original leads unchanged.
- [x] Prepare latest workspace changes for requested publication after redistribution verification; basic security checks passed, earlier deep Voiso/Email Finder findings disclosed. Publication request follows; completion is not yet verified.

- [x] Add Gmail brand icon to email template navigation/header and Gmail-like Roboto typography to email templates and WhatsApp inbox; signed-in header screenshots and computed fonts verified, sending unchanged.

- [x] Keep the prospect schedule scoped to the selected agent, allow only Admin or that agent to access it, and rename/move Today’s deals below Follow-ups & callbacks without changing its Interested figures. Temporary agent saw their own prospect in the UI; another agent request was rejected; test prospect removed, 29 tests pass and build OK.

- [x] Use the real WhatsApp logo for the inbox and shared WhatsApp navigation; signed-in icon screenshot verified, build OK.

- [x] Change WARM FLOW capitalization to Warm Flow throughout visible labels; signed-in navigation, heading and browser title verified.

- [x] Rename Daily target history to Routine achievements and move it between Real call activity and Serving Foxes’ reaction; signed-in section order verified, figures unchanged.

- [x] Rename Marketing to Prospects and New Companies to WARM FLOW, strengthen workspace icons and use a growth chart for Performance; Email Finder restricted in navigation, server actions and database access to Admin only. Admin page navigation verified; temporary approved member redirected, finder data hidden and write-back denied; twelve role tests pass and build OK. Not published.

- [x] Arrange Performance sections in the requested order and replace Today’s Spark with an energetic picture-backed Thought of the Day; figures and permissions unchanged. Signed-in desktop/mobile layout and picture loading verified, no page errors or mobile overflow, build OK. Not published.

- [x] Expand private reactions to eighteen choices and make Today’s Spark an elegant picture-backed daily quote; rotation and privacy unchanged. Picture loading and all eighteen choices verified signed in, desktop/mobile inspected, nine tests pass and build OK. Not yet published.

- [x] Keep Unicorn and Popcorn emojis visible in the combined calendar alongside dates and saved private reactions; signed-in desktop/mobile checks and build passed.

- [x] Combine dates, private reactions and supplied 2026–2027 England holidays in one calendar; points and six-note notepads open on date clicks. Signed-in holiday/date dialog and Admin reaction picker checked, mobile fits, eleven tests pass and build OK. Not yet published.

- [x] Replace daily points summary with a date-click calendar and dated notepad containing both scores and three notes per side; permissions unchanged and previous notes preserved. All six notes saved/reopened through the signed-in panel, mobile checked, temporary record removed; nine tests pass and build OK. Not yet published.

- [x] Add daily Unicorn and Popcorn points (3 each by default), a short editable note, and Admin/HR/Senior editing with recipient reads; private reactions unchanged. Real member save/reopen and mobile layout verified; temporary record removed, eight tests pass and build OK. Not yet published.

- [x] Shorten the company reaction heading with the recipient’s name and add a shared sales-motivation note rotating daily on London time; private emoji access unchanged. Named heading and shared note verified signed in on desktop/mobile, five tests pass and build OK. Not yet published.

- [x] Add daily emoji calendar to Performance: Admin-only protected posting, recipient-only reads and one emoji per member/day. Internal Admin save and recipient readback verified; Admin history read hidden, member write rejected; desktop/mobile checked, 3 tests pass, temporary data removed. Not yet published.

- [x] Refresh Performance and Data Analytics with colorful metric highlights, achievement progress and clearer charts; populated signed-in dashboards and a 29-record Interested drilldown verified, Analytics period switching and desktop/mobile fit checked; 17 existing tests pass, figures and permissions unchanged.
- [x] Extend the light, vibrant, calm professional appearance through shared navigation, headers, tabs, forms and tables across member-facing pages; authenticated Marketing, New Companies, email templates, WhatsApp and My Attendance pages checked with no page errors. Not yet published.

- [x] Compress SMS to five messages per prospect on days 1, 3, 7, 10, 13; first three at 07:19 and last two at 17:14 London time. Consent/reply/opt-out rules and overall thirteen-attempt retention unchanged; database blocks sixth SMS. No existing schedules needed conversion; internal five-step save/readback verified and removed; 26 tests passed, no SMS sent. Publication still required for live sending.

- [x] Show Real call activity by month with daily drilldowns and month navigation; schedule shows all-time eligible Interested/Callback prospects across sources, all-prospect scope for managers and own prospects for members; desktop/mobile verified.

- [x] Build consent-based Twilio SMS follow-ups with 13 workbook-day previews, London timing, stored history and reply/opt-out stops; remove inactive notices. Internal future schedule saved/read back then removed, authenticated idle processor verified, 65 tests pass; no SMS sent.
- [ ] Publish SMS callback and verify real outbound delivery after publication; automatic job is configured but the new sending code is not on the live site yet. No existing prospect enrolled without recorded consent.

- [x] Replace misleading completed follow-up actions with all active Interested/Callback prospects below 13 attempts, including undated prospects; 42 tests pass, all eight real members' summary/list totals agree, Diksha's 12 prospects visible with attempts; history unchanged, no customer contacted.

- [x] Submit supplied bank_account_confirm_am template to Meta for New Companies only; readback PENDING, not activated and no message sent.

- [x] Clarify prospect follow-up history and next actions using recorded sends and actual sequence states; signed-in populated prospect verified, schedule guide collapsed.
- [x] Enforce explicit cross-channel opt-outs and Admin-only monthly reviews; member read hidden and consent renewal denied, Admin review saved without restarting contact, explicit renewal verified, temporary prospect removed; 60 tests pass. SMS requests can be recorded manually; automated SMS receiving/sending is not implemented. External lemlist campaigns and direct Voiso/phone-app activity are not controlled by the CMS guard.

- [x] Enable Data Analytics and Email Finder for Senior and HR/Quality; New Companies for every approved role with canonical prospect claims and call/email/WhatsApp actions. Member New Companies read and HR Analytics/Finder read verified; separate template controls visible only to Admin.
- [x] Add highlighted monthly closed-deal target 6 and approved-funding target £250,000 with Admin-only edits; Admin save verified, member write blocked, temporary figures removed; 105 tests passed.
- [ ] New Companies email/WhatsApp sending awaits Admin-provided separate template text and approved WhatsApp selection; no customer call/message sent during verification.
- [ ] New Companies separate messaging awaits Admin-provided company-specific content; 13 new editable SMS drafts are now visible in the prospect schedule.

- [x] Retain currently dated follow-up prospects until 13 newly recorded combined call/message attempts or a changed outcome; remove early Mark done actions. Tested one call + one saved email and remaining calls through attempt 13; temporary records removed, 34 tests passed. Earlier removed prospects and historical attempt reconstruction remain unverified.
- [x] Use connected Twilio +44 7700 148597 instead of the WhatsApp number for the pending SMS setup.

- [x] Link Performance activity figures and charts to matching live records, including callbacks and distinct-per-day Interested entries.
- [x] Fix Follow-ups stale lists, errors and bounded pagination; live member verified with 2 today, 9 upcoming, 1 overdue and 249 completed, including page two; immediate refresh after changes.
- [x] Add supplied Interested/Callback preparation timeline against current prospects and editable personalised SMS drafts; 34 tests pass, desktop/mobile no overflow, no customer messages sent.
- [ ] Activate new timed multi-channel deliveries after SMS-capable sender/service and calendar connection are supplied; current schedule is preparation-only, existing Funding/WhatsApp automation unchanged.
- [x] SMS start selection and 13 workbook-day SMS previews implemented with Twilio +44 7700 148597 and supplied London times; calendar appointment/invitation automation remains separate and unfinished.

- [x] Enable shared/personal email editing and editable send drafts with private per-member revocation, enforced for database and file writes; temporary member saved a shared template, revocation disabled editing and blocked direct database update; test changes restored.
- [x] New email sends snapshot customer/company/member details for subsequent manual and automatic follow-ups; editable company/member fields verified in signed-in draft, 29 email tests passed, no customer email sent.
- [x] Replace home, sign-up, pending-access, calling and email hierarchy/control wording with friendly team copy; private controls only appear in Admin; build reports OK.
- [x] Add workbook WhatsApp sequence on days 0, 1, 3, 5, 7, 9, 11, 14, 17, 20, 23, 26, 29, 33; explicit opt-in enrollment, approved-only sending, delivery gate and stop on any reply; reuse hourly callback.
- [x] Show workbook templates and live Meta approval status in Admin; 23 tests passed and signed-in real lead submission correctly blocked while Meta approval incomplete, no customer message sent.
- [ ] Workbook live send verification awaits Growth plans Meta approval and publishing; 13/14 approved at last check. Automatic reply conversations from the workbook are not enabled; any reply stops follow-ups for staff handling.

- [x] Add 13 personalised Funding follow-up templates and WhatsApp equivalents; first two include after-call openings, company/name/signatures personalised, unsupported figures and lender fee-free claims removed against verified business terms.
- [x] Add durable automatic 2–3-day Funding email follow-ups after new first proposals, reply-stop and admin controls; real first proposal and automatic follow-up sent to requesting admin, queue advancement and recorded-reply cancellation verified, temporary records removed; 24 tests pass. Hourly schedule checks due messages with up to one-hour delay; publication required for its new endpoint.
- [x] Submit all 13 WhatsApp follow-up templates for Meta approval; Admin shows PENDING, existing active template unchanged.
- [x] Original 13 WhatsApp follow-up drafts approved by Meta; workbook sequence now shown separately in Admin.

- [x] Show shared email templates on member configuration pages and support private file/picture attachments on editable templates; picture/PDF save and reopen verified, MIME payload tests passed; no customer email sent.

- [x] Personal Funding/Energy templates for all approved members: own configuration page, private editing, shared inboxes and send selection; member save/reopen/delete and mobile layout verified, database rejects shared edits and other-owner creation; 22 email tests passed. No email sent.

- [x] Attach the supplied Funding Options Proposal PDF to Funding email 1, including admin tests and visible attachment previews; other templates and custom emails unchanged.

- [x] Agent contact editing: primary details plus additional names/phones/emails on assigned leads, with timeline recording and permission checks; admin save/reopen verified and temporary contact removed, permission tests passed.

- [x] Simplify WhatsApp to one Send message action with automatic agent name and editable customer name/amount; signed-in lead form verified without sending.

- [x] Editable WhatsApp funding amount, agent name and client name in lead and inbox sends; signed-in forms checked without sending, substitution tests passed. Personalised greeting submitted; Meta approval pending.

- [x] Diagnosed all three real send failures (Meta 131042: account currency not configured); lead dialog and inbox now show readable delivery failures and a safe Meta billing link. Signed-in real lead and conversation checked; 10 tests passed. No additional message sent.
- [x] WhatsApp-only Funding button, amount form, separate paginated reply/delivery inbox, signed durable delivery storage and bounded recovery added; signed-in desktop/mobile and pending-template rejection verified, no customer message sent.
- [x] WhatsApp delivery confirmed by stored Meta delivered callbacks on 17 and 18 November; previous payment failures remain historical.
- [x] Email changes cancelled by user; existing email features untouched.
- [x] Supplied Funding Enquiry Received – Confirmation submitted and saved with per-send amount for £X; Meta readback status APPROVED on 17 November 2026.

- [x] Companies House only: capture director DOB, find up to three matching officer records per director, retain provenance and bound 30-minute error retries. All 81 feed tests and typecheck passed; signed-in page has no errors. GURNS ORG live search returned no alternate matching officer records; no company data changed and nothing published.

- [x] Companies House only: fixed feed typing errors; verify candidate websites by registered number/name before using contacts, persist proof and show its column. All 51 feed tests and full typecheck passed; signed-in page loaded 50 actual rows without errors. Not published.

- [x] Companies House qualification, director appointment contacts, phone-based lead protection and New Companies view updated; unlinked rows requeued previously, feed tests and signed-in view verified without publishing.

- [x] Make the six overall Performance boxes clickable with paginated matching records and lead timelines. Signed-in verification matched 1,332 real calls, 1,294 assigned, 982 to call, 312 called, 74 connected and 2 interested; next page and lead timeline verified, 14 tests passed.

- [x] Add isolated Companies House storage, authenticated processing endpoints, enrichment rules and atomic lead insertion/tagging. Processing tests pass; live provider-to-lead flow awaits credentials.
- [x] Add manager-only New Companies view and admin settings. Signed-in desktop/mobile settings persistence and unauthenticated endpoint rejection verified.
- [ ] Verify live Companies House collection after user publishes: both CH secrets present, Firecrawl linked, default settings row created, and active managed schedules created (stream every minute; directors/enrichment every two minutes). Each published endpoint tested once with cron credentials returned HTTP 404 HTML, not JSON; publication is required before stream duration and provider results can be verified.

- [x] Refine Analytics period controls and add All time across figures, charts, lead lists and summary/activity downloads. Signed-in check showed 3,142 all-time attempts versus 711 this month, matched 34 Interested leads, downloaded full-history activity and found no mobile overflow; five period tests passed.

- [x] Compact Analytics heading and controls; group downloads under Export. Signed-in desktop/mobile checks verified navigation and a summary download; 15 period/backup tests passed.

- [x] Add Day / Week / Month analytics periods with date navigation; signed-in checks verified real-day counts, matching Interested lead lists and CSV exports, with no mobile overflow. Four period tests pass. Current lead inventory and detailed full backup remain unfiltered.

- [x] Admin Positive/Negative review for lemlist CSV leads, with single/bulk marking and Positive/unreviewed/negative filters. Signed-in check verified review persistence and assignment to a member; original review and assignment restored. Twelve rule tests pass.

- [x] Custom Funding/Energy emails in the existing send window; retain templates, inbox permissions, counts and timeline records. All 17 email tests passed; signed-in desktop/mobile form checked, subject/message required and draft retained. No customer email sent for testing.

- [x] Real calls on Performance: Voiso call records synced every 5 minutes; only answered calls with 30+ seconds of talk and no automated menu count; credited by the member who logged the outcome on that number, otherwise by Voiso login. Backfilled 7,080 records; checked on Diksha's page (950 real of 3,225 dialled).
- [x] Call-back date required for Interested and Callback; those leads show in Follow-ups on that day and stay as overdue until called. Checked in the Log call window (Save stays off until a date is picked); no call was saved.

- [x] lemlist replies in the CMS: replies only, all campaigns; shown on the matching lead (highlight + timeline, stays until Mark as read); unknown people become new leads; every replying lead gets the "lemlist" tag; reply from the lead timeline through lemlist. Imported the 3 real replies; the Reply box was opened but no reply was sent.

- [x] Attendance clock-in: non-admins must log in to Attendance to use the CMS; Available / Break / Unavailable / Log out; 9-hour auto log out; Unavailable, Break and Available rules with monthly 3-strike warnings and emails from hr@; bell alerts for Admin and HR; Roles tab updated. Rule check + HR email verified with a temporary test shift; the member log-in screen was not tried while signed in as a team member.

- [x] Funding & Energy lead emails: two buttons per lead, admin templates, timeline entries, reply detection with row highlight, unread reply filter/count, backup export and analytics figures. Verified end-to-end with a temporary test lead (send, real reply detected, highlight cleared on opening the timeline), then removed it. Both inboxes connected (funding@ / energy@theservingfoxes.co.uk).

- [x] Add detailed Data Analytics ZIP backup with summaries, lead details, call history and timelines; verified a real download with 18,157 leads and 1,856 call attempts.
- [x] Expand Hiring backup with email sent/not-sent reports, totals and all recorded timestamps; verified 781 candidates, 413 emailed, 368 not emailed and 781 PDFs. Earlier resend dates are unavailable because only the latest invitation date is stored.

- [x] Add versioned, validated Marketing and Hiring backups and admin-only restore buttons.
- [x] Verify real Marketing and Hiring backup downloads and repeat restores: 59,218 Marketing records and 782 Hiring records were kept unchanged; all candidate PDFs were included and checksum-validated. Missing-record restoration logic is tested, but no production records were deleted for testing.

- [x] Make "Delete all filtered" always ask for three confirmations, the last one typed DELETE; verified in the live preview that all three screens appear and the final button stays disabled until DELETE is typed.

- [x] Move the Rate CVs action onto the Candidate directory header row beside Upload CVs; verified in the live page that both sit on one row.
- [x] Compact the unrated CV notice and action in Hiring; verified against the live candidate list.


- [x] Replace stacked hiring tables with focused position/experience navigation, detailed filters and pagination.
- [x] Verify hiring filtering and navigation against the live candidate list.

- [x] Lead detail side panel: lead info header + timeline (created, assigned/unassigned, call clicked, outcome logged with notes and actor)
- [x] Record timeline events: lead create, assignment changes, dial clicks
- [x] Backfill timeline events from existing leads, assignments and call logs

- [x] Add Senior consultant role (everything except Hiring and changing admins), admin role picker in Members and an informational Roles sub-tab in Admin.
- [x] Rework roles: HR / Quality consultant (Hiring + Data Analytics), Senior consultant (no Hiring, no Admin panel, cannot add leads); Roles sub-tab updated.

- [x] Add the uploaded Serving Foxes brochure as an optional email and WhatsApp attachment; approved templates unchanged, image-window checks and delivery records enforced. Signed-in email selection/image loading and closed-window WhatsApp disabling verified; 22 tests pass, build OK. No live customer send performed; not published.

- [x] Fix Warm Flow WhatsApp routing to its own approved bank-account template, remove funding amount/workbook options for company leads across message screens, and configure the four company parameters. Meta approval read confirmed bank_account_confirm_am; company controls verified signed-in. Real sending remains unverified while Meta 80008 limits template checks; code not published.

- [ ] Funding acknowledgement and automatic account-manager confirmation drafts prepared with Confirm button and supplied company-authority URL; durable confirmation queue and processor added. Meta rejected the submission request with 80008; both templates still need submission/approval and Funding activation. No customer sends performed.

- [x] Reduce repeated WhatsApp template checks causing Meta 80008 limits: fetch only on opening a message, share concurrent server lookups, reuse five-minute results and pause after Meta limits; signed-in company form displays clear limit message. Meta account restriction itself remains outside app control.

- [x] sf_warm_flow_director_confirm: submitted 2026-11-19 22:48 UTC (id 1810226153576647, MARKETING) on the +44 7733 824096 WhatsApp account. APPROVED by Meta (checked 2026-11-20 08:15 UTC).

- [x] Meta lead ads: form discovery with confirmed mappings and overrides, connection panel, dry-run then confirmed historic import (no WhatsApp by default), Imported badge and call-now ordering, Meta health strip and waiting alerts. Blocked: META_PAGE_ACCESS_TOKEN / META_APP_SECRET / META_VERIFY_TOKEN must be saved via the secure form before forms can be discovered or imported.

- [ ] Publish Meta app (Live mode) in Meta developer dashboard — user action, needs privacy policy URL
- [ ] Performance page: hide Today's deals interested numbers; numbers only in Routine achievements
- [ ] Routine achievements: remove per-day numbers; click a day shows Interested (light pink), Confirmed (light green), Onboarded (light blue) counts
- [ ] Today's deals band: clean "Interested" label, bar fills toward 5 automatically, no numbers or call stats
- [x] Performance page: removed Follow-ups & callbacks; Activity/Overall/Real call/Routine achievements/Reaction behind dropdowns for everyone; Today's deals is a clean Interested bar with no numbers; Routine achievements day click shows Interested (pink), Confirmed (green), Onboarded (blue). Verified signed-in, build OK, tests pass.
- [ ] Follow-up date rule: members may move a follow-up date freely only after customer confirm / a call / active channel talks; otherwise (e.g. missed call) max within next 24 hours
- [x] Everyone follow-ups view restricted to Admin + Team Leader (UI, hook and member_follow_up_reminders database guard); members see only their own. Admin Everyone view verified signed-in.
- [x] Follow-up date rule: guard_follow_up_date trigger + lead_follow_up_engaged function; free moves only after confirm/call/active talks, else max next 24 hours; picker hides later options with hint. Engagement function verified on real leads; integration test added.
- [x] Funding email 1: member enters funding amount; Admin approval before sending
- [ ] Connect hello@servingfoxesglobal.com Gmail (non-funding service emails wait for it) — waiting on user

## Synchronize Assistant and enforce private answers
- [x] Reuse canonical reminders, Performance and Analytics reads; enforce own-only Assistant access for non-admins on every lookup.
- [x] 145 tests passed. Signed-in selected-member chat verified Danish: 618 assigned, 5 distinct Interested, 1,336 attempts, 14 historical daily Interested activity. Canonical channel-aware follow-up list and counts agree. Non-admin scope covered in tests; no separate member session exercised. No leads changed or messages sent.

## Assistant Learning knowledge
- [x] Remove Playbook tab and Hiring lookup from Assistant; answer shared Learning and coaching questions from existing guides, preserving private own-only reports.
- [x] 146 Assistant tests passed; signed-in Learning answer not browser-checked. No messages sent.
- [x] Explain the CONSENT CHECK — DO NOT CONTACT warning from its actual source.
- [x] Explain CALLED SCOPE CHECK — DO NOT CONTACT label.
- [ ] Websites not shown to members — waiting on which screen

## Team Leader Follow-ups and Performance parity
- [x] Share Admin team reminder lists, prospect details and Performance Follow-ups tab with senior consultants; preserve unrelated Admin controls and private agent schedules.
- [x] 53 focused tests passed; signed-in Admin and simulated Team Leader member selection, Everyone option, Performance tab, follow-up drilldown and prospect details passed. Real Team Leader session not exercised; no messages or records changed.

- [x] Customer Support: Interested leads and WhatsApp tabs; senior consultants see both (contacts stay Admin only).

## Today’s caller uploads — 16 December
- [x] Combine both uploads: 296 rows become 162 unique companies; initial checks leave 115 candidates, with 47 existing/shared-phone/unusable-phone exclusions.
- [x] Finish connected Lead Parser verification of all 115 candidates: 113 Active companies with usable phones, two placeholder-phone exclusions; the final whole-record duplicate guard excluded one additional existing match.
- [x] Import 112 new prospects and assign 16 each through the protected assignment action to today’s seven callers: Ankit, Areef, D Varshaa, Diksha, Saman, Sameer and Sibra. Verified all 112 assignments, Active status, unique primary phones and assignment history; 73 emails, 99 websites, 47 additional phones and 31 additional emails retained. Existing leads untouched; no messages sent. Thirteen existing duplicate/parser rule tests passed.

## Warm Flow deployment
- [x] Added an Admin-only Warm Flow section in Prospects with paginated records, selection and guarded Deploy to caller controls.
- [x] Reset 256 assigned outbound Warm Flow prospects without booked follow-ups through protected assignment; booked follow-ups and inbound conversations remain unchanged. Admin-only Warm Flow section confirmed by user.
- [ ] Unassign booked follow-ups or inbound conversions only after explicit go-ahead; scope question was skipped and must not be repeated.
- [x] Admin browser selection and intercepted deployment payload passed without real transfers; 12 Warm Flow tests passed and build OK.
