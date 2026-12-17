<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- All Gmail sends (Hiring invites, Funding/Energy lead emails) go through src/lib/gmail.server.ts, which picks the connection by matching its real address to the configured sender (hiring_config / email_inboxes) and refuses to send if none matches — linked key numbering can differ between environments.
- Lead email inbox settings live in email_inboxes (one row per kind) and email_templates holds many named templates per kind; lead_emails.template_id plus a unique (lead_id, template_id) index enforce the once-per-lead rule in the database, not just the UI. email_templates.sender_* columns are legacy, kept only for old backup restores.
- Lead emails are written only by server code after the can_email_lead check (lead_emails, lead stamps and per-kind counts on leads, lead_events); every send starts a new Gmail thread, replies are matched by thread ID in a cron route, and the unread highlight lives on leads.unread_reply_at, cleared via mark_lead_replies_seen — so row rendering never needs extra queries.
- Hiring candidate views use shared pure filtering helpers, bounded candidate fetch batches and one paginated table; this keeps position/experience filters consistent and avoids silent API row-limit truncation or unbounded row rendering.
- Hiring position labels and new CV uploads use the shared position formatter so entered and displayed names remain consistent.
- CSV files are tags (csv_source_leads) over the single leads table; per-CSV work reuses the Marketing Leads tab via the search_leads csv_source filter — never copy leads per CSV, so call data stays in one place.
- Follow-ups live on leads (follow_up_at/follow_up_note), separate from call outcomes — so outcome analytics and interested targets stay unchanged.
- Lead assignment changes go through the assign_leads database function; a trigger blocks moving/unassigning leads with a follow-up date unless the admin-only override is set — so the lock holds for every path.
- "Follow-ups done" is derived only by the followups_done_by database function (first call or Mark done after each follow_up_set event, before any reschedule, credited to whoever did it) — so Performance counts and lead lists never disagree and past history counts without a backfill.
- Caller follow-up pages sort through the shared follow-up helper before rendering section headings so each date bucket appears only once per page.
- Email Finder writes back to Marketing leads only through the finder_write_back database function (admin-checked) — so the "never overwrite a real email unless replace is on" rule and timeline entries live in one place.
- Deleting a CSV deletes its only-tagged, unprotected leads in server-side batches (csv_delete_step) behind a deleting_at flag, so an interrupted delete resumes instead of leaving a half-visible CSV.
- Module backups include versioned raw JSON and checksums alongside offline CSVs; restoration uses an admin-checked insert-only database function so retries never overwrite existing records or duplicate original IDs, and requires referenced accounts to exist first.
- Candidate backup PDFs use candidate-ID archive folders and immutable restore paths to prevent same-filename collisions; every candidate PDF must be available for a restorable export.
- Detailed backup reports use shared pure helpers over the same paginated raw export records; latest lead outcomes and historical call attempts are separate counts, and hiring reports expose only recorded invitation history to avoid inventing timestamps.
- Backup exports read tables through the shared keyset-pagination helper (unique key ordering, never offset ranges), because offset pages time out on 200k-row tables.

- Roles are admin, Team Leader (senior_consultant), hr_consultant and member in user_roles; the database enforces them with is_manager() (lead management, shift corrections), can_view_analytics() (read-only analytics data), can_view_team() (read-only team attendance and performance), can_manage_hiring() (Hiring data) and admin-only has_role checks for lead inserts, the Admin panel and role changes, while the UI mirrors the same matrix from src/lib/roles.ts — so hiding a button is never the only protection.
- Attendance statuses live in work_status_periods under each work_sessions shift; non-admins change status only through the work_set_status database function (server time, direct shift writes blocked), and a once-a-minute cron route (attendance-check) records attendance_violations with partial unique indexes for idempotency, and sends warnings from the HR Gmail inbox — rule thresholds live only in src/lib/attendance-rules.ts.
- Live attendance uses shared shift eligibility; shift-time corrections use per-member guards to prevent self-edits.
- Learning links share constants and one card to prevent drift.
- lemlist replies come in only through src/lib/lemlist.server.ts (5-minute cron route lemlist-replies plus the admin "Check lemlist now"), polled from the lemlist activities API instead of webhooks because lemlist webhooks are unsigned; replies are stored in lemlist_replies with a unique activity_id so overlapping checks never duplicate, and CMS answers go out through the lemlist inbox API in the same thread (recorded in lemlist_sent).
- Voiso call records sync into voiso_calls only through src/lib/voiso-calls.server.ts (5-minute cron route voiso-calls plus the admin "Sync Voiso calls"); the real-call rule lives only in src/lib/voiso-calls.ts (stored as is_real), and voiso_attribute_calls() credits each call to the member who logged an outcome on that number near the call time, falling back to the Voiso login (ID, then email) — because Voiso logins are shared and CMS Voiso IDs are unreliable.
- Interested/Callback outcomes require a call-back date: the Log call dialog uses needsCallbackDate() and the leads_require_callback_date trigger rejects a new logged call without one.
- Member-facing CMS notification emails (attendance) go to profiles.notification_email when set, otherwise the login email — so a member can get notices at a different address without changing their sign-in.
- CH lead pushes require website proof to block unverified contacts.

- Unified engine safety and backup rules live in src/lib/AGENTS.md; follow them for all shared follow-up changes.
- Prospect dropdowns page all agent_prospect_tracks contacts; optional outcome filters never redefine eligibility or sending.
- WhatsApp credentials are resolved per number: null keeps the outbound gateway unchanged; explicit inbound secret references use raw Meta tokens with verified WABA membership, subscription, branding and active-state checks so accounts never fall back to each other.
- WhatsApp reply controls and authenticated sends share canReplyToWhatsApp; approved assignment and lead-scoped reply times prevent ownership/window bypasses.
- Warm Flow concern answers are written backend-first by record_warm_flow_concern (service-only, one transaction: warm_flow_concern_answers unique on WhatsApp message id, lead process/inbound/source, inbound item, timeline); new_companies.converted_inbound_at follows leads.follow_up_direction via trigger so the outbound Warm Flow list hides converted leads; inbound lists dedupe per lead (warm-flow-lists.ts) and refresh by realtime on inbound_items.
- Warm Flow choice replies (warm_flow_reply_energy/bank/funding in warm_flow_messages) are plain text sent once per lead (reply_state reservation) right after record_warm_flow_concern, before routing and independent of caller availability; energy bill media goes only to the private lead-bills bucket at <lead_id>/<message_id>.<ext> (jpg/png/pdf, 10 MB, bounded download), recorded in warm_flow_bills and readable only through lead visibility with short signed URLs; one polite notice per lead for unsupported files (bill_reject_state).
- Meta form processes take effect only after Admin confirmation (ad set > campaign > form overrides); historic imports are dry-run first, dedupe by leadgen id/phone/email, mark inbound_items.imported and suppress automatic WhatsApp unless explicitly allowed for young opted-in leads.
- Gate tracks by member_processes for privacy.
