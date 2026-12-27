# Fix prompt: BriefReady bugs found by testing

You are working on the BriefReady codebase (Next.js app deployed at https://briefready-gules.vercel.app/). BriefReady reviews a client's request and sorts 12 project decisions (Goal, Audience, Pages, Features, Content, Images and files, Deadline, Budget, Hosting and domain, Maintenance, Approval process, Definition of done) into Settled/Confirmed, Vague/Unclear or Not mentioned, using the client's exact words as evidence. The review runs through POST /api/review (gemini-3.5-flash-lite, with a rule-pattern fallback). Data is stored in the browser's IndexedDB.

Automated tests found the bugs below. Fix each one at its root cause. Because the AI model's output varies between runs, do not rely on prompt wording alone. Wherever the app makes a promise (its "How it decides" rules, what the scope states, which questions are open), enforce it with deterministic code after the model responds.

## Must fix (each failed repeatedly in automated runs)

### 1. Vague-word rules are not enforced (failed 2/2 runs)
The app's own "How it decides" dialog says that vague words ("modern", "quickly", "ASAP", "simple", "around", and dates without a year) are ALWAYS Unclear.
Input:
"Build a modern website quickly for my yoga studio. Keep it simple, around 5 pages, launch by 15 March."
Actual:
- "launch by 15" is marked Confirmed and only "March" is Unclear.
- "around 5 pages" makes Pages Settled.
- Budget shows as Vague even though money is never mentioned.
- No question asks for the exact launch date or the year.

Expected:
- "modern", "quickly", "simple", "around 5 pages" and the whole phrase "15 March" are Unclear.
- Pages and Deadline are Vague, never Settled.
- Budget is Not mentioned.
- The Ask list includes a question asking for the exact launch date including the year.

Fix: add a post-processing pass on the review result, applied to both the model path and the fallback path. It should:
- Downgrade to Unclear/Vague any item whose quote contains a vague term, an approximation ("around", "about", "approx", "~"), or a date with no year.
- Treat a date as one span (for example "15 March"), and never split the day from the month.
- Never assign a decision bucket other than Not mentioned when there is no supporting quote in the text.
- Make sure every Vague or Unclear decision that blocks a quote generates a question.

### 2. Answered questions stay in the Ask list after a client reply is approved (failed 2/2)
Steps:
1. Review: "Hi, we need a website for our bakery Sweet Crumbs in Pune. It should have 4 pages: Home, Menu, About, Contact. Budget is ₹40,000. We want it modern and launched ASAP. We will send photos later."
2. Click "Add client reply" and enter: "Launch date is 15 March 2026. Hosting: we already own sweetcrumbs.in on GoDaddy."
3. Click "Compare with the brief", then "Approve all" and confirm.

Actual: Deadline and Hosting and domain become Settled, but the Ask tab still lists "Do you already have a domain and hosting account, or should those be set up?" under Priority 2 / Hosting and domain.

Expected: when a decision becomes Settled, every question tied to that decision is removed from the Ask list, from the Message/Chat/Email draft and from the count on the Ask tab. This must still hold after a reload.

Fix: derive the questions from the current decision state, or remove them by decision/topic key when a change is approved, instead of matching on question text. Check the persisted IndexedDB record too.

### 3. The locked scope loses the actual agreed values (failed 2 of 3 runs)
Steps: review the bakery request above, open the Scope tab and click "Lock scope".

Actual: "In scope" shows generic labels such as "Website for bakery", "Four pages" / "Four specific pages" and "Project budget". The drafted client message says "Budget: - Project budget". One run did show "Budget of ₹40,000", so the result depends on the model.

Expected (product owner's rule): a locked scope must state the real agreed values, such as "Pages: Home, Menu, About, Contact" and "Budget: ₹40,000". A scope the client agrees to must include the price and the deliverables.

Fix: build the in-scope lines from the settled items' verbatim evidence quotes, not from a model-written summary label. Alternatively, validate that each line contains the key values (numbers, amounts, named items) from its quote, and fall back to the quote when it doesn't. Apply this to the panel, the copied message and the WhatsApp/email text.

### 4. "We will send photos later" is not Settled (failed 3/3 runs)
With the bakery request above, Images and files ends up Vague or "Not agreed yet".

Expected (product owner's rule): Images and files is Settled, with the evidence "We will send photos later". The client has stated who supplies the photos. The missing date doesn't make the responsibility vague.

Fix: in the classification guidance and the post-processing rules, treat a clear statement of who provides content/images/files as settling that decision, even when no date is given. Add this example to the rule set or the few-shot examples.

## Should fix (seen during manual exploration; each confirmed once)
5. Inconsistent evidence labels:
   - "launched ASAP" is labelled "Direct quote" while being flagged Unclear.
   - The pages quote shows "Paraphrase" in the UI but has evidenceType "direct_quote" in the exported JSON.
   - The Brief labels the hosting quote "Unverified" after Hosting is Settled.

   Labels should come from one source of truth and agree with the decision status.
6. The Scope draft lists Goal as agreed ("Website for Sweet Crumbs") while Goal is also listed under "Not agreed yet" and shown as Vague. A decision must appear in only one of those lists.
7. Editing a note (Edit → Save) changes only the card's text. The decision bucket, Brief, Scope and Ask are not updated. Either propagate the edit or make clear in the UI that it is only an annotation.
8. The sample scan generates the question "Which month corresponds to the target launch date of 18 [unclear] 2027?". Don't show the internal "[unclear]" placeholder to users; rephrase it, for example "the month in '18 ___ 2027' is unreadable".
9. Archived projects have no Unarchive/Restore action in My Projects.
10. Change check: "Same budget please" in a message that asks for new work is not flagged. When a client asks for extra work at the same price, flag it as a budget/price impact.
11. The "Try sample meeting" page shows two "Get results" buttons. During manual exploration, the one under the transcript panel showed "Paste a client request before starting the review." and did nothing (the automated run passed, so check both buttons). Also, "View full transcript" lists speakers and timestamps but no spoken text.

## Do NOT change
- The "Client replied YES" checkbox on a locked scope is unticked by default. That is correct; keep it that way.
- Empty-input messages ("Paste a client request before starting the review.", "Paste a message from the client before checking against scope.") are correct.

## Done when
For each must-fix bug, add a regression test (unit tests on the post-processing functions with the exact inputs above, plus a component or integration test where possible). Then run each bakery and yoga input 3 times against the real model and confirm the expected result every time.
