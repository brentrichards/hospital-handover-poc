# Hospital room handover inspections

This browser demo uses a fictional Queensland hospital. Inspect rooms against their schedules, record evidence, and follow outstanding work through the register and return visits.

[Open the inspection app](https://brentrichards.github.io/hospital-handover-poc/) · [Open the published field guide](https://brentrichards.github.io/hospital-handover-poc/field-guide.html) · [Print the QR and Code 128 labels](examples/door-labels.svg) · [View the B03 schedule](examples/hospital-b03.json) · [Print all 18 QR labels](examples/labels-b03.html)

Use fictional observations and staged photographs. This public demo is intended for field testing on a tablet or roving laptop. Walk review and repair verification are demo records. Clinical occupancy, building compliance and contractual acceptance require their own authorised processes.

## Start a room inspection

1. Allow camera access if you use **Scan label**. Select the attached camera and point it at one printed code. QR and Code 128 are supported. If access is denied or the camera cannot focus, type the room number or select a room from the directory.
2. Confirm the room and check its building, level and area. **W-101** is a ward room, **A-201** is a shared office and **S-301** is a store. B03 includes 18 rooms across 14 layouts. Use the links below the directory for earlier B01 and B02 inspections, which retain their original checklists. Try W-103 for two beds or IC-401 for intensive care. Each inpatient bed in this fictional schedule has two oxygen outlets and one suction outlet. Record visible fixtures separately from commissioning evidence. These quantities are demo assumptions.
3. Open the plan or the room data sheet to check the drawing revision, expected quantities and room-specific exceptions. For a separate fictional PDF, use **View a schedule PDF** and the device's PDF viewer to zoom.
4. Record a result against each relevant check. A counted check includes the observed quantity. For three double power points where the sheet specifies two, confirm both listed positions in W7. Choose Add item on plan, tap the third location, choose Double wall power point (GPO) · W7 and select Add to inventory. The numbered pin is included in W7 automatically. Tap a fixture or numbered extra to attach a photo and note. Choose Apply to item, then Save inspection to include the evidence in the report. A blue dot marks items with evidence. To create an outstanding work entry, tap the item and choose Raise defect. Review the observation, select severity, explain the impact and choose Save inspection and defect. This copies the current photo, note and plan location into the defect. Use Open linked defect to review it. To close out a saved defect, tap the item (or its repair pin for an extra on a return visit), select Close out defect, add an after photo, repair note and name, then save the repair report. The item stays outstanding until a different inspector passes the linked check, taps Verify and close defect and records their name and verification note. Saved defects appear on the plan with a red exclamation mark for outstanding work, an amber clock for repairs awaiting verification and a green tick for verified closure. Tap a defect badge on the plan or in the round report to see its saved photos, notes and dated repair decisions, including the verifier. Older defects may have no recorded opening date. Tap the fixture itself to record a result or repair. Select Closed in the register to review the photos and decisions. Select Edit inventory on an extra to change its details or remove it. For an unlisted item, choose Other item and enter its name. Use Extra inventory for items absent from the sheet. Save the inspection to include these details in the round report. A commissioning check requires an evidence reference to pass. If the room is inaccessible, select that access status and record the reason for a revisit.
5. Use **Save inspection** to commit checklist and finding changes for the round report. **Save and mark reviewed** also requires a result for every applicable check, access to the room and confirmation of any room note.

## Record findings and evidence

| Finding | When to use it | What to record |
| --- | --- | --- |
| Defect | A required item is missing, wrong or damaged | Observation, impact, severity and the related check where applicable |
| Alteration | A change to an existing item or its position is requested | Requested change, requester role, benefit, priority and plan location |
| Enhancement | Additional or improved provision is requested | Requested change, requester role, benefit, priority and plan location |
| Clarification | The scope or evidence needs resolving | Question, next step and responsible role |

A failed check or a confirmed missing or wrong-type fixture creates a linked defect draft. Add the observation and rationale and select a severity. The defect scale runs from **S1 Critical** to **S4 Minor**. If there is an immediate concern in the real world, follow the site's escalation procedure.

## Alterations and enhancements

On the room plan, tap an existing fixture or extra inventory item and choose **Request alteration or enhancement**. To place a request elsewhere, choose **Request alteration or enhancement** above the plan and tap the location. Describe what should change and the expected benefit, then choose a priority from **P1 Time-sensitive** to **P4 Future opportunity**. Add a requester role, notes or a photo when useful. For a move, open **Mark a proposed location** and tap the destination. **Save request** adds the request to the register and keeps any checklist edits in the inspection draft.

Request pins use **A** for alterations and **E** for enhancements. A **To** pin marks a proposed destination. Tap a pin or choose **Manage request** in the **Alterations & enhancements** register to follow it through to verification. Open the room from a register entry to edit the request description or plan locations, then select **Save inspection**.

1. **Assess and estimate.** Start assessment and enter the estimated cost in AUD, including zero when there is no expected cost. Record the estimate basis and any funding source. You can revise the estimate during assessment.
2. **Submit and decide.** Submit the request for approval. The app retains the scope, plan locations and estimate submitted for the decision. Record the approver's name, role and decision note. Use **Return for reassessment** when the proposal needs to change.
3. **Track the work.** Start work after approval. Record completion with a description of what was done and attach a photo if useful. The request moves to **Awaiting verification**.
4. **Verify.** Record who checked the completed work and how it met the approved scope. Include a photo if useful. Select **Return for rework** when the work needs correction.

The register filters by type, status, priority, area and trade. It shows the current estimate, decisions and evidence, with matching entries available for print or CSV export. The round report records the decisions and photos for the selected inspection. The app stores the names and roles entered by the user in this browser.

### Group requests and report across rooms

Open **Alterations & enhancements → Management dashboard**. Choose **Create proposal** and select saved requests from at least two rooms. The dashboard also suggests ungrouped requests of the same type with matching descriptions. Inspect the selection before saving. A request belongs to one active proposal at a time.

Use **Manage proposal** for an action available to all linked requests. You can apply a common estimate per request, submit the proposal or record a group approval. The action is recorded in the proposal and each room's request history. Use the individual requests to track work, completion, rework and verification.

Filter the dashboard by area or proposal to review estimated and approved costs, missing estimates and verification progress by room. Approved costs are current authorised estimates in AUD. Completed work includes requests awaiting verification. **Download room CSV**, **Download proposal CSV** and **Print management report** use the selected dashboard scope.

- Add a finding note and a text location so someone else can find the issue. Open **Place plan pins** and tap or click the drawing to add numbered pins. The app stores the drawing and revision with the position.
- Set **Photo stage** to **Before repair** or **After repair**, then choose images using **Add finding photos**. Add a caption for each photo. The app accepts up to three new photos per finding per visit and resizes each to a JPEG of at most 500 KiB.
- Use **Open camera for photo** for a separate room-level image. Preview, retake or save it. Each visit has one room-level photo that can be downloaded as a JPEG.
- Use **Start dictation** for the room note if the browser offers on-device speech. Australian, UK and US English are checked in that order. Install a language pack if offered, stop to review the transcript and select **Confirm note**. Typed entry is always available. Editing a confirmed note requires reconfirmation.
- Wait for **Draft saved on this device** before reloading. Reopen the same room and baseline to recover the checklist draft, finding text, photos and pins. Select **Save inspection** to include those changes in the round report.

## Worked Stage 9 example

Use **A-201**, check **A7**, the six scheduled double wall power points. Each double outlet counts as one assembly.

1. **Visit 1.** Mark G01–G04 present, G05 confirmed missing and G06 unable to verify. Record the discrepancy and link the defect to A7 using the draft the app created. Give it an S2 rating for this example, add a before photo and pin G05 on the room plan. Save the inspection.
2. **Start the return visit.** Select **Start return visit** and confirm. The app archives the saved checklist, notes and evidence from visit 1. Visit 2 starts with a fresh checklist and the outstanding defect, including its before evidence and origin.
3. **Record the reported repair.** Find the carried defect, choose **After repair** and attach a staged photo of the replacement. Set **Repair status** to **Repair reported**, enter a fictional reporter name and describe the work. Save the inspection.
4. **Verify the repair.** Reinspect all six A7 positions. To pass A7, each must be verified as the correct fixture at its specified position. Select **Verified closed**, enter a different fictional verifier name and record what was checked. Save again. If G06 is still hidden, A7 stays unresolved and the linked defect cannot be verified closed.
5. **Check the history.** Open **Round report** and expand **Previous inspections**. Check that visit 1 still shows the original G05 failure and G06 uncertainty. Visit 2 shows the before and after photos and both repair decisions. A verified defect stops counting as open and stays in the history. Set its status back to **Open** with a name and reason if it needs rework.

The demo checks that reporter and verifier names differ. Staff identification and role permissions belong to a future internal service.

## Read and export the round

- **Checks assessed** counts passes and failures against applicable checks. **Verified delivery** counts passes against applicable checks. Approved exclusions are removed from the denominator.
- **Units present** counts required fixtures confirmed in the specified positions. Missing, wrong-type and unverified units are tracked separately. Extra fixtures do not offset missing fixtures elsewhere. Check A7 in visit 1 for **4 of 6 present, one confirmed missing and one unverified**.
- **Rooms reviewed** records whether the walk was reviewed. Defects and unresolved hold points can still prevent a room from being ready for review by the project team.
- **Visited rooms** shows recorded activity. **Whole round** also includes untouched rooms. The summary uses each room's current visit. Prior visits are shown in the history.
- **Print / save PDF** opens the browser print dialog with saved checklist results, findings, confirmed notes and photographs. Leave **Previous inspections** expanded when printing history. Check the tablet's print preview before saving.
- **Download JSON** exports structured checks, findings, notes, pin coordinates, repair events and visit history. Images appear as metadata in JSON and as images in the printable report. Neither export publishes evidence to GitHub.

## Outstanding work register

Select **Outstanding work** to see defects and clarifications across the current baseline. Search the description, room, finding reference, trade or owner, or use the room, area, trade, owner, rating, type and status filters. The summary counts outstanding findings, critical findings, overdue items and repairs awaiting verification. Dates are assessed in Brisbane time. Use **Refresh saved findings** after making changes in an inspection.

Each finding can record a trade, internal owner role, target date and required action. Enhancements and clarifications have follow-up statuses. Outstanding findings carry into the next visit, and the register includes earlier closed findings when all statuses are selected. Open a room to inspect or change its findings. A critical S1 defect shows an immediate escalation reminder. Record the action, contact role and time in the finding.

**Export filtered CSV** downloads the matching rows for use in a spreadsheet. **Print filtered work list** prints the matching register, including a trade-specific list when a trade filter is selected. CSV excludes photographs, notes and plan pins. Use the inspection report and JSON export for more detail. The register reads saved inspections and does not include unsaved drafts.

## Storage and troubleshooting

- Saved work stays in this browser profile on this device. A different tablet, laptop, browser profile or baseline has separate data. Clearing site data or using private browsing can remove saved work.
- If the room schedule fails to load, check the connection and reload. The demo expects a connected browser.
- If the camera is missing or busy, close other camera apps and check site permissions. Enter the room number manually to keep working. For dictation, check microphone permissions and local language support, or type the note.
- If **Start return visit** is disabled, commit the current inspection first. If the report omits an edit, return to the room, save the inspection and refresh the report.
- If a photo or draft fails to save, keep the page open and follow the storage message. Reload recovery depends on the local write completing.

## Project and development

[GitHub repository](https://github.com/brentrichards/hospital-handover-poc) · [B01 room schedule](examples/hospital.json) · [Example room plan](examples/office.svg)

The app is plain HTML, CSS and JavaScript. GitHub Pages serves the static files, and IndexedDB stores local inspections, evidence and visit history. The QR and barcode decoder is bundled with the app. Run `python -m http.server 8000 --bind 127.0.0.1` from the project directory for a local preview and open [localhost](http://127.0.0.1:8000/). The public demo uses HTTPS for device permissions.

The internal service design, product review and test protocol are maintained in the local project documentation. Keep actual plans, patient or staff details and project evidence in the authorised environment.
