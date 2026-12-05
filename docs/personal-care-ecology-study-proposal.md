# Personal Care Ecology: Intake and Researcher Dashboard

Status: implemented locally and tested with synthetic data; not deployed. Firebase Admin and Vercel configuration are required before recruitment. See [setup instructions](research-dashboard-setup.md).
Date: 2026-12-05.

Implementation notes: the questionnaire uses six main stages, including Welcome. Past events ask for the decision made. Private invitation links exchange once into a same-browser session; switching devices requires a replacement link. Demographic questions remain at the start of the interview study, so they are not collected twice. Completed interaction uploads retain the existing Firebase submission path; bulk researcher export and a retention/deletion UI are not included.

## Confirmed Decisions

- The new track is for patients with diabetes and caregivers describing the care of someone with diabetes. A caregiver is not assumed to have diabetes personally.
- Each participant is asked for two personal life-changing events. Past, current, and upcoming events are eligible; timing and status must be recorded.
- The researcher reviews submitted information before any AI map preparation.
- Preserve the existing fixed-case study as a separate track, principally for clinicians.
- Study mode becomes the researcher entry point. Participants enter through a private invitation link.

## Design Goal

Collect enough participant-reported information to build an understandable care map without asking participants to design a graph or learn ecological systems terminology.

Use a short, mobile-friendly guided questionnaire. A 10-15 minute completion time is a design target to test in a pilot, not a participant-facing promise yet. Most answers should be selections; free text should normally be a phrase or one or two sentences.

The questionnaire is not an AI advice experience. Do not show inferred dynamics, strategies, or a finished interactive map before the study. This helps keep preparation distinct from the intervention being evaluated.

## Participant Questionnaire

The main progress indicator has five sections: Your care, Connections, First change, Second change, and Review. Introduction and explanations sit within these sections; do not expose a long list of tiny steps.

### 1. Welcome and Whose Care

Suggested introduction:

> Before we meet, tell us about the people and things involved in diabetes care, and two changes that affected that care. Short answers are fine. You can pause and return using this link.

Explain the central term once:

> Your care ecology means the people, routines, tools, information, and everyday circumstances that shape how your diabetes care happens. It includes care at home, at work, and through health services, not just medical treatment.

For caregivers, replace "your diabetes care" with "diabetes care for the person you support."

Ask:

- "Are you describing your own care or the care of someone you support?" Prefill from the researcher invitation, but allow correction before continuing.
- For caregivers only: "What is your relationship to the person you support?" Partner, family member, friend, another relationship with text entry. Request a relationship, not a name.
- "Which language would you like to use?" Reuse supported languages.

Include approved information about storage, researcher access, subsequent AI use, and contact for questions. Do not treat a checkbox on this screen as a replacement for the study's consent process.

Do not require real names, addresses, dates of birth, employer names, clinician names, insurance numbers, medical records, or medication doses. Describe one care recipient per submission.

Reuse existing demographic answers where available. If background questions are collected here, ask them once and carry them into the study. Diabetes type, duration bands, and other care-relevant conditions may be useful, but should not become a clinical history form.

### 2. Choose What Is Part of Care

Prompt:

> Which people and things are part of this diabetes care? Choose what fits. You can add something in your own words. You do not need to include everything.

Present one category at a time, with a small selection count and an editable summary of choices. Use checkable tags, not drag-and-drop. Nothing is preselected. Show a manageable starter set and a "More choices" control.

| Everyday category | Example tags |
| --- | --- |
| People who help | Partner, family member, friend, doctor, diabetes nurse, pharmacist, dietitian |
| Daily care | Taking medicine, checking glucose, meals, physical activity, appointments, foot care |
| Tools and supplies | Medicines, insulin, glucose meter, glucose sensor, insulin pump, care supplies, phone |
| Information | Care plan, glucose readings, prescriptions, appointment notes, reminders |
| Services and access | Clinic, pharmacy, insurance or coverage, transport, costs |
| Everyday life | Work or study, housing, food access, language, cultural or religious practices |

Every category has "Add your own" and "Nothing to add." A custom label can be edited or removed like any other tag. Do not force participants to assign a custom item to a technical layer or category.

Selection follow-ups should be brief and contextual, for example:

- Partner: "What does this person help with?" Meals, medicine, appointments, emotional support, something else.
- Glucose meter: "How does this fit into care?" Checking glucose at home, sharing readings, something else.
- Transport: "How do you usually get to care?" Walk, drive, public transport, help from someone, something else.

Reuse these answers to build descriptions and candidate connections. A predefined description is only a suggestion until confirmed; selecting a tag must not silently assert details such as frequency, access, or clinical effectiveness.

### 3. Make a Few Connections

Prompt:

> How do these people and things work together? Tell us about the connections that matter most.

Use short sentence builders using already selected items:

- "My partner helps me with [meal planning]."
- "I share [glucose readings] with [my diabetes nurse]."
- "I get [supplies] from [my pharmacy]."
- "[My work hours] make [appointments] harder to attend."

Offer relevant sentences based on the participant's own prior selections, not AI inference. They can confirm, edit, remove, add another, or choose "I will explain this at the interview."

Do not ask for all possible pairs of factors, require a connection quota, or assume that choosing two tags establishes a relationship. Unknown connections stay unknown. Collect practical support and constraints as well as information exchange; the current information-flow model alone is not sufficient.

### 4. Explain a Life-Changing Event

Suggested copy:

> A life-changing event is a change in your life that changes how diabetes care happens or how you get support. It can make care easier, harder, or both. It does not have to be dramatic.

Offer a few balanced examples:

- Moving home or changing work hours.
- A change in costs, insurance, or access to supplies.
- Starting with a new care team.
- Gaining or losing practical support.
- A new health problem or a change in family responsibilities.

Add: "These are examples, not a checklist. Your change may be different. Share only what you feel comfortable discussing."

Avoid long, detailed examples that invite participants to copy a fictional scenario. Offer event categories as optional starting points, with "A different change" and text entry.

### 5. First Change and Its Effects

Break this into two short screens: the change, then what it affected.

#### The Change

- "What changed?" A brief sentence; optional category selection can help start it.
- "When did this happen, or when do you expect it?" Approximate month/year or a broad time period. No exact date required.
- "What is its status?" Happened and settled / happened and still affects care / happening now / expected or planned / not sure.
- "What did you need to decide, or what are you unsure about now?" One short optional answer. Do not ask for the eventual solution or recommend one during intake.

Establish the correct starting point:

> Think about care just before this change. Was anything different from the people and things you listed?

Show the selected factors with Same / Edit controls. Allow items to be added, absent, or described differently for this event. For an upcoming event, the starting point is current care.

#### What It Affected

Prompt for past/current events:

> Which parts of care changed because of this event?

Prompt for upcoming events:

> Which parts of care do you think might change?

Show the participant's factors as grouped, selectable tags. Selected factors reveal compact follow-ups:

- "Did this make care harder, easier, both, or are you unsure?"
- "What changed?" Optional brief note.
- Where relevant: "Was this newly available, no longer available, or still available?"

Ask whether any previously confirmed connections changed, with choices such as stayed connected, changed, stopped, or not sure. Do not mark every connection touching an affected factor as broken.

Allow adding a new person or resource created by the event. Keep the distinction between observed and expected effects. "Affected" does not mean "harmed," and no numerical severity score is necessary for intake.

### 6. Second Change

Repeat the same short flow with the participant's existing factor list. Explicitly identify it as a different event, and allow a different before-event care arrangement.

Do not force a second event when someone cannot identify one or does not wish to describe it. Offer "Discuss another change at the interview" and flag the submission for follow-up. The researcher can require clarification before launching a two-event study, without asking participants to invent an experience.

### 7. Review and Submit

Show a concise summary with editable groups:

- People and things in care.
- Connections the participant confirmed.
- First change: timing, status, starting point, affected items.
- Second change: the same information.
- Items marked for discussion.

Keep AI-generated content out of this review. A successful submission message appears only after the server confirms saving it. Explain whether the link remains editable and how to request a correction.

## Low-Burden Interaction and Visual Design

- One main question group per screen, with a stable Back and Continue area.
- Clear headings, readable body text, familiar icons with labels, and the existing restrained teal action color.
- Short optional explanations behind disclosure controls; no wall of introductory text.
- Category tags wrap naturally on phones; selected tags remain editable.
- Persist progress with visible Saving / Saved / Not saved states. An unavailable network must not falsely report success.
- Permit returning to earlier screens without losing answers. Deleting an item must resolve or explicitly review its dependent connections and event markings.
- Keyboard-operable controls, screen-reader labels, and touch-friendly targets. Meaning is never conveyed by color alone.
- Existing read-aloud support can be reused; no audio recording or uploads in the initial version.
- Ask follow-ups only for selected items, and reuse answers rather than asking for the same description twice.
- Missing or uncertain answers trigger researcher follow-up, not invented graph content. Do not silently carry an event's effects into the other event.

## Researcher Dashboard

### Entry and Tracks

Study opens researcher sign-in, not a public list of participants. After authentication, show two tracks:

1. Personal care ecology: patient and caregiver intake, review, map preparation, and study launch.
2. Existing fixed-case study: preserve the current clinician-oriented procedure, scenario configuration, condition ordering, questionnaires, and exports.

Changing the entry point must not expose researcher actions through legacy study query parameters. Preserve current sessions and stored records through explicit compatibility handling rather than deleting or overwriting them.

### Participant Workflow

1. Create an entry using a subject code, participant role, and language. Subject codes must not overwrite another entry accidentally.
2. Generate an invitation URL using the configured production Vercel/custom-domain origin, not localhost or an incidental preview deployment.
3. Copy the link for the researcher to send. Display invitation expiry and revoke/reissue actions.
4. Track Invited, In progress, Submitted, Needs clarification, Ready for review, Ready for study, In study, and Completed states. AI preparation is a separate explicit action/status, not implied by submission.
5. Review raw answers and request clarification or record researcher notes without overwriting the participant's original wording.
6. After review and the appropriate consent, choose Prepare map with AI. Send only approved, necessary content.
7. Review proposed factors, connections, placement, and event effects. Each suggestion identifies its source and can be accepted, edited, or rejected. Inferences must not masquerade as participant reports.
8. Confirm the map with the participant at the interview, then freeze the approved version for that study session.
9. Assign the two events to the text-description and interactive conditions, and choose/counterbalance condition order separately from event assignment.
10. Launch the study using the frozen data from Firebase. Record the map version, intake revision, event assignment, condition order, and subsequent edits with the results.

The pre-interview invitation is not a researcher credential. A separate scoped study-session link may be issued for the interview so participants never need the dashboard passcode.

## Data and AI Boundaries

Preserve four distinct representations:

1. Participant report: original answers and submission revisions.
2. Researcher review: corrections, notes, and follow-up status with attribution.
3. AI proposal: suggested entities, relationships, event effects, model metadata, and source references.
4. Approved study map: a versioned snapshot accepted for the session.

Each event needs its own before-event snapshot or explicit overrides, plus observed/expected and positive/negative/mixed/unknown effects. Do not map every affected item into the existing disrupted/broken state.

The text condition and interactive condition should be generated from the same approved data model, using the assigned event. Define which AI-generated material belongs in the common case description and which is part of the interactive intervention. Avoid quietly enriching only one condition's initial facts.

Use participant-appropriate labels throughout prompts, descriptions, tutorials, decisions, and question wording; loading new entities alone will not remove the current fixed-case references to Jordan. Any changes to research measures require researcher review rather than automatic rewriting.

Treat participant text as data, not AI instructions. Validate model output against a bounded schema, verify references, and never let the model retrieve another participant's record. No background AI preparation on submission or page load.

## Access and Privacy

The requested shared passcode can support the initial researcher gate, but verification must happen on the server. Do not embed it in frontend JavaScript, a public environment variable, documentation, or an invitation URL. Prefer individual researcher accounts for real deployment because a shared passcode cannot identify which researcher performed an action.

Use secure, expiring HttpOnly sessions; login throttling; authorization on every research endpoint; and appropriate cross-origin/request protections. UI hiding is not access control.

Participant links should use high-entropy, revocable invitation tokens. Store token hashes, not recoverable plaintext tokens. Exchange the token for a scoped session and remove it from the visible URL where practical. A subject code alone must never grant record access. Do not send invitation tokens to analytics or include them in application logs or referrers.

New intake and researcher-only collections should deny direct public/client access. Use a narrowly scoped server API with Firebase Admin credentials configured privately in Vercel. Keep the existing completed-study submission protections intact.

Firebase server libraries bypass Firestore Security Rules, so every server handler still needs authorization and input validation; adding the Admin SDK does not secure an endpoint by itself. See [Firebase security rules documentation](https://firebase.google.com/docs/firestore/security/rules-conditions) and [Firebase Admin setup](https://firebase.google.com/docs/admin/setup). Server credentials belong in deployment secrets, not source control; see [Vercel environment variables](https://vercel.com/docs/environment-variables).

Clearly disclose storage of personal care information, interview interactions, and AI conversations. Offer a contact/process for correction or withdrawal consistent with the approved protocol. Define retention and deletion before collecting real records. Avoid collecting names or identifying information about care recipients and other people mentioned by caregivers.

## Existing Implementation Implications

- The existing entity and flow model can support much of the visualization, but it needs explicit provenance and richer impact types.
- `client/src/types/ecology.ts` currently describes disruptions and broken information flows. Positive or mixed changes and practical-support relationships need intentional representation.
- `client/src/lib/studyConfig.ts` currently resolves events only against the sample patient's scenarios. Personal sessions need an authorized loader, not a participant ID inserted into the existing URL alone.
- The current Firebase submission path uses anonymous browser ownership and does not provide researcher listing/review access. Add an authenticated server layer; do not relax rules to allow public reads by subject code.
- Vercel functions can host the dashboard/intake API, but production origin and server-side Firebase credentials must be configured before online invitations are usable.

## Research Questions to Resolve Before Recruitment

- Confirm whether the task concerns a decision made at the time of the event or what the participant would choose now. For past events, outcome knowledge may affect responses; keep that distinction explicit.
- Choose event eligibility and pairing criteria. Two personal events can differ substantially in complexity, consequences, and familiarity; randomized condition order does not eliminate those differences.
- Review the protocol and participant information for the move from a fictional case to personal health-related information and third-party caregiver descriptions.
- Confirm consent scope for AI processing, retention, withdrawal, and researcher access. Researcher review is necessary in this design but does not itself replace participant consent.
- Pilot comprehension and burden with patients and caregivers before fixing required fields or claiming a completion time. Test both phone and desktop use.
- Keep the personal and clinician fixed-case tracks identified separately in exports and analysis.

## Implementation Sequence and Acceptance Checks

1. Establish protected researcher access, private data boundaries, and invitation lifecycle. Test direct endpoint access, expiry, revocation, rate limiting, and cross-participant isolation.
2. Build questionnaire, autosave/resume, revisioned submission, and researcher review. Test custom tags, both roles, uncertain/missing answers, offline errors, and dependency edits.
3. Add researcher-triggered AI preparation and approval. Test that submission never invokes AI and that suggestions cannot overwrite reported facts.
4. Load approved personal maps and event-specific baselines into the study. Verify both condition orders, both event assignments, participant labels, and frozen-version reproducibility.
5. Verify that the existing fixed-case clinician study, questionnaires, exports, and Firebase submission protections still work.
6. Run a synthetic end-to-end production check only with approval; do not upload real participant data as a test.

This document records the proposed design only. No dashboard, questionnaire, authentication, Firebase rules, or deployed application behavior was changed while preparing it.
