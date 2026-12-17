# Team Hub Customer Support API

Backend only; no Suite pages or menus changed. Database changes are applied. The HTTP route was published and its public authentication/CORS behaviour verified on 24 November 2026.

## Endpoint

Published endpoint: `https://servingfoxes.blankedge.co/api/public/support-send`

`POST` with `Authorization: Bearer <current login access token>` and `Content-Type: application/json`. The server verifies the token and checks existing `has_role` results for Admin or Super Admin. Cross-origin bearer requests use `credentials: 'omit'`; OPTIONS returns 204 with wildcard CORS. Error responses also include CORS.

### Send

Customer Support email requires the contact's `email_assigned_to` to match the authenticated sender. All contacts initially remain unassigned. Admin/Super Admin assigns, reassigns or clears the contact using `support_assign_email(p_contact uuid, p_user uuid = NULL) -> void`; NULL removes permission. The assignee must already have Customer Support access (Admin/Super Admin); assignment does not grant a new role. The contact stays assigned for ongoing emails until changed. No sender, including Super Admin, bypasses the assignment. Missing/mismatched/revoked assignments return HTTP 403; checks happen before inbox lookup, inside the atomic reservation and again immediately before dispatch. WhatsApp and Suite email sending are unchanged. Contact lists and send context expose `email_assigned_to`; real assignment actors remain only in the private support audit.

```json
{
  "action": "send",
  "contact_id": "<support contact UUID>",
  "channel": "whatsapp",
  "body": "Message text",
  "subject": "Email subject only",
  "template_id": "template_name:en_GB",
  "template_vars": ["Alex", "Example Ltd"]
}
```

`action` defaults to `send`. `subject` is required for email. `template_id` and positional `template_vars` are optional for WhatsApp, but an approved template is mandatory outside the number-specific 24-hour inbound window. The stored template body, not the supplied draft body, is used for template sends. Static headers/buttons are supported; dynamic/media headers or dynamic buttons are rejected rather than guessed.

Success: `{ "ok": true, "message_id": "<provider ID>" }`.

Failure: `{ "ok": false, "error": "<clear reason>" }` with HTTP 400 (invalid input), 401 (invalid/missing JWT), 403 (role/opt-out), 404 (missing contact), 409 (window/configuration), 413 (oversized input), 429 (rate limit), or 502 (provider/send-recording failure). Ambiguous sends are stored for review and must not be blindly retried.

### Approved templates

```json
{ "action": "templates", "contact_id": "<support contact UUID>" }
```

Returns `{ "ok": true, "templates": [{ "template_id": "name:en_GB", "name": "name", "language": "en_GB", "status": "APPROVED", "components": [] }] }` for the contact's explicitly selected number. Listing never sends or consumes the rate budget.

## Portal RPCs

All are SECURITY DEFINER with fixed search_path, guarded inside the function, and revoked from PUBLIC/anon. Optional filters default to NULL. UUID arguments may be NULL only where described.

### Admin and Super Admin

```text
support_list_contacts(p_status text = NULL, p_service uuid = NULL, p_search text = NULL, p_source text = NULL) -> jsonb
support_status_counts() -> jsonb
support_set_status(p_contact uuid, p_status text) -> void
support_set_service(p_contact uuid, p_service uuid, p_enabled boolean) -> void
support_add_note(p_contact uuid, p_body text) -> uuid
support_thread(p_contact uuid) -> jsonb
support_contact_open(p_contact uuid) -> boolean
support_send_context(p_contact uuid) -> jsonb
```

Lists return `{total, unread_count, contacts}` with all service flags and note_count; at most 1,000 contacts, newest first. Thread returns up to the latest 500 messages ordered oldest-to-newest, including channel, direction, body, subject, timestamps, provider ID, number, delivery state, failure_reason and media; opening it marks the support contact read, not the Suite lead reply read. Counts include all five statuses, including zeros.

### Super Admin only

```text
support_whatsapp_chats(p_search text = NULL, p_number uuid = NULL) -> jsonb
support_email_candidates(p_search text = NULL) -> jsonb
support_add_contact(p_source text, p_source_ref text, p_name text, p_phone text, p_email text, p_number uuid, p_receive_everything boolean = false) -> uuid
support_remove_contact(p_contact uuid) -> void
support_upsert_service(p_id uuid, p_name text, p_active boolean) -> uuid
support_upsert_quick_reply(p_id uuid, p_title text, p_body text, p_channel text) -> uuid
support_delete_quick_reply(p_id uuid) -> void
```

Pass NULL p_id to create a service/quick reply; otherwise updates that ID. Chat and email intake lists contain at most 500 recent candidates. WhatsApp intake requires phone and selected connected-number UUID. Removing a contact deletes only support-owned notes/flags/status history; original leads/messages remain.

### Internal service-only RPCs (not callable by the portal)

```text
support_reserve_send(p_actor uuid, p_contact uuid, p_channel text) -> uuid
support_finish_send(p_reservation uuid, p_message_id text, p_body text, p_subject text = NULL, p_sender_email text = NULL, p_sender_name text = NULL, p_kind text = NULL, p_lead uuid = NULL, p_thread text = NULL, p_template text = NULL) -> void
support_fail_send(p_reservation uuid, p_error text, p_unknown boolean = false, p_message_id text = NULL) -> void
```

Helper functions: `support_allowed(p_super boolean = false) -> boolean`, `support_require(p_super boolean = false) -> void`, `support_actor_name() -> text`, `support_phone_key(p_phone text) -> text`, `support_email_key(p_email text) -> text`. Trigger functions are not granted to portal users.

## Storage and safeguards

- Eight RLS-protected support tables; authenticated direct writes are denied in favour of guarded RPCs. `support_audit` is Super Admin-readable only. `support_send_log` is own-user readable by permitted roles and not client-writable.
- Services: Card machines, Business funding, Business bank account, Energy, Insurance, Website, EPOS.
- Existing Meta records are backfilled and new inserts copied idempotently by source/ref. Inbound WhatsApp/email updates affect only already-added support contacts.
- Status/service/note/send changes have private audits. Super Admin appears as System with NULL actor IDs in shared support history and Suite lead/email records; shared WhatsApp/SMS/lemlist send actor IDs are also masked. Original support actors remain in private audit. Existing tested Suite actor histories had no Super Admin rows requiring a data backfill.
- Atomic per-user reservations prevent concurrency bypasses: 30 attempts in a rolling minute. Failed/ambiguous reservations also consume the minute budget conservatively. The HTTP route maps the database limit refusal to 429.
- Existing cross-channel lead opt-outs are checked by normalized phone/email, with inbound STOP checks for contacts without a matching lead. Checks repeat immediately before dispatch. Selecting a support status or receive_everything never overrides opt-outs.
- WhatsApp uses the contact's explicit connected-number credentials and existing signed, durable webhook/reconciliation pipeline. HTTP acceptance is not proof of delivery; later stored callbacks determine delivered/read/failed.
- Email uses the existing configured Funding/Energy inbox chosen from the matching lead process (Energy -> Energy, otherwise Funding), no mailbox fallback, and starts a new Gmail thread. **Existing lead_emails requires a lead_id: email sends for contacts without a matching Suite lead are safely refused with 409. No marketing leads or relaxed constraints are created.**

## Verification

Publication verification (24 November 2026): the custom-domain endpoint returned OPTIONS 204 and POST 401 with `{ok:false,error}` for a missing bearer token. Both included wildcard CORS. This confirms the endpoint is reachable and enforces login; no provider request or message was made. A fresh backend scan completed without active critical findings; older deep/dependency scan results remain stale, so this is not a full security certification.

## Separate Team Hub integration handoff

The existing Serving Foxes Team Hub project was inspected at commit `149c536c` through a read-only snapshot. It already has `/support`, but its data layer still calls a nonexistent Edge Function and expects several different database shapes. This chat cannot edit that separate project. Open Team Hub and implement the following there; do not add support pages to the Suite or recreate the backend tables.

- Replace `supabase.functions.invoke('support-send')` in Team Hub's `src/lib/support.ts` with POST fetch to the published endpoint above. Get the current user's access token from the shared-login client, use `Authorization: Bearer <token>`, JSON, `credentials: 'omit'`, handle HTTP failures and `{ok:false,error}`, and never log tokens or auto-retry ambiguous sends.
- `support_list_contacts` returns `{total,unread_count,contacts}`, not an array. Map `contacts`; preserve totals. Its `services` array includes **all** services; select only entries whose `enabled` is true. Read `whatsapp_number_id` as the number identity and `email_assigned_to` as the email assignment.
- Use backend source `meta_lead`, not `meta`, for source filters/intake; avoid treating all Suite leads as Meta leads. Existing Meta intake already auto-syncs into support contacts.
- Read `support_send_context(p_contact)` for the selected contact's authoritative `contact_open`, number-specific `last_inbound_at`, email assignment and matching lead. Disable email unless the signed-in user is assigned, and surface backend refusal if permission changes. Do not derive reply eligibility from another number's thread messages.
- Add Admin/Super Admin contact assignment controls using `support_assign_email(p_contact uuid,p_user uuid = NULL) -> void`; NULL clears it. Only existing support-access users can be assigned. Refresh selected contact/list/context after assignment or removal; do not display Super Admin identity in Suite views.
- Template lookup must include the selected `contact_id`: `{action:'templates',contact_id}`. Scope its query key to that contact/number, retain returned `template_id` (`name:language`), and parse BODY components for editor previews. Do not perform a contact-free template lookup.
- Omit absent optional subject/template fields from send JSON instead of passing null. Send a string `body`; include the rendered body for template sends if needed by the existing request schema. Plain email requires subject/body. Approved WhatsApp template rules and number checks remain enforced by the endpoint.
- Fix status-history reads to `old_status,new_status,changed_at` and sort by `changed_at`, not the nonexistent `from_status,to_status,created_at` fields.
- Quick replies use channel `both` (not `any`). Upsert has only `p_id,p_title,p_body,p_channel`; delete calls the separate `support_delete_quick_reply(p_id)` RPC, not `p_delete` on upsert.
- Intake candidate mappings need `whatsapp_number_id`, `last_message`, `last_message_at`, and `number` for display; do not confuse the display phone number with the connected-number UUID.
- Verify signed-in Admin/Super Admin contact list, filters, assignment save/readback/removal, thread/read state, notes/history and approved-template loading. Verify member exclusion, unassigned email denial, correct origin/preflight, and 429 handling using mocked providers. No customer sends during wiring or testing.

Assignment update: 26 automated tests passed, including unassigned/wrong-user denial, revocation before dispatch, Super Admin no-bypass and unchanged WhatsApp. Signed-in Admin saved/read back/removed an assignment through the portal RPC; the live preview endpoint refused email before assignment and after removal. Temporary contact/audits were removed. No assigned-email provider call was attempted.

21 automated rule/endpoint tests passed. Signed-in Admin exercised list/count/status/service/note/thread; Super Admin exercised intake/service/quick replies/removal and private audit; member saw zero contacts and received RPC/endpoint denial. Forty concurrent database reservations allowed exactly 30 and rejected 10. Synthetic acceptance saved a masked sender and private real actor; duplicate completion was rejected. Normalized inbound STOP blocked reservation and HTTP dispatch. Meta insert sync and WhatsApp unread update were checked with temporary fixtures. All fixtures were removed. No customer sends, no publication, and actual recipient delivery/template listing on live provider accounts remain unverified.