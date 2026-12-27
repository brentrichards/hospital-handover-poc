# Hospital room handover inspections

Inspect a fictional hospital room against its issued schedule, locate and document discrepancies on the plan, and track repairs and requested changes through verification. The public demonstration uses fictional observations and staged photographs.

[Open the inspection app](https://brentrichards.github.io/hospital-handover-poc/) · [Inspector guide](https://brentrichards.github.io/hospital-handover-poc/field-guide.html) · [Print B03 door labels](examples/labels-b03.html) · [View the B03 schedule](examples/hospital-b03.json)

## Choose a room and inspect it

1. Enter a door number, choose a room from the directory or use **Scan label** with a camera. QR and Code 128 are supported. Confirm the building, level, area and room before recording evidence.
2. Open **Plan and data sheet** to see the drawing revision, expected quantities and room-specific exceptions. The default fictional baseline **B03** contains 18 rooms across 14 layouts, including inpatient, intensive care, emergency, consultation, utility, office and store rooms. Baselines **B01** and **B02** remain available below the directory and keep their own inspection records.
3. Tap a fixture to record whether it is present, missing, the wrong type or unable to be verified. The marker shows the result and a blue dot indicates item evidence. Use **Enlarge plan**, **Locate a fixture** or **Jump to check** to move between the drawing and checklist. A record-based check needs an evidence reference for a pass. For an inaccessible room, select the access status and enter a revisit reason.
4. Use **Add item on plan** to place an observed extra. For example, in W-101 confirm the two scheduled double power points under W7 and pin a third as extra. The report shows its location and includes it in the observed inventory. Verified quantities still depend on the required positions. Tap any fixture or numbered extra to attach a photo and note, then choose **Apply to item**.
5. Use **Save inspection** to commit checklist and finding edits to the report. **Save and mark reviewed** requires room access, a result for every applicable check, and confirmation of any room note. A reviewed inspection can still have failures or open work.

Camera access is optional. Use **Open camera for photo** for a separate room photo. Room notes can be typed or dictated using a compatible browser's on-device speech. Confirm the text to include it in the printable report.

## Defects and return visits

A failed check or a fixture marked missing or wrong creates a linked defect draft. To save from the plan, tap the item and choose **Raise defect**. Review the observation, choose severity S1–S4, describe the impact, and select **Save inspection and defect**. The defect records the current item location, photo and note. Use a clarification for unresolved scope or evidence.

Start a return visit after saving the current inspection. The app archives the prior visit and carries open defects forward. On the plan, choose **Close out defect** to report the repair with an after photo, note and name. A different named verifier can choose **Verify and close defect** once the linked check passes. The app checks the entered names. Staff identities and authority are outside this demonstration.

Tap the red outstanding, amber awaiting verification or green closed badge to see the defect's recorded dates, decisions, notes and before and after photos. Badges are also available on the marked-up plans in the round report.

**Outstanding work** lists defects and clarifications across the selected baseline. It can filter by room, area, type, severity, trade, owner or status. The default view shows open work, including repairs awaiting verification. Choose **Closed** for closed findings. Print the filtered list or export CSV with notes, location, photo counts and repair history.

## Alterations and enhancements

An **alteration** proposes a change to an existing item or its location. An **enhancement** proposes additional or improved provision. Both are tracked independently of the original inspection results.

| Stage | Workflow |
| --- | --- |
| 1 · Capture | Tap a fixture or extra to choose **Request alteration or enhancement**, or use that action above the plan and tap a location. Describe the change and benefit and choose a priority from P1 Time-sensitive to P4 Future opportunity. Add the requester's role, notes or a photo if useful. For a relocation, pin the proposed destination. **Save request** adds it to the register and retains incomplete checklist edits in the draft. |
| 2 · Assess and deliver | Tap a request pin or choose **Manage request** in the register. Record an AUD estimate with its basis and optional funding source. Submission captures the scope, plan locations and estimate. Record approval, deferral, decline or a return for reassessment. Start approved work, record completion, then verify it or send it for rework. Completion and verification can include photos. The history keeps the recorded people, roles, notes, dates and visit references. |
| 3 · Group and report | Open **Alterations & enhancements → Management dashboard**. Create a proposal with saved requests from at least two rooms or review suggestions based on matching descriptions and request type. Apply a shared estimate per request or an assessment or approval action available to every member. Completion, rework and verification stay with the individual room request. |

Plan pins use **A** for alterations, **E** for enhancements and **To** for a proposed destination. The register can search or filter by proposal, room, area, type, priority, status and trade. Open a room from the register to edit the request details, then select **Save inspection**.

The dashboard filters by area or proposal and shows estimated and approved costs in AUD, requests without estimates, completed work awaiting verification and verified progress by room. Approved cost is the currently approved estimate. Completed work includes requests awaiting verification. A room is fully verified when all its tracked requests in scope are verified. Declined requests and requests closed in legacy records are excluded from that progress denominator. Use **Download room CSV**, **Download proposal CSV** or **Print management report** for the selected scope.

## Reports and exports

- **Round report** shows visited and whole-round scores, current room results, visit history, marked-up plans, confirmed notes, photos and recorded decisions. Prior visits remain available under **Previous inspections**.
- **Checks assessed** counts passes and failures. **Verified delivery** counts passes. Both use applicable checks as the denominator and exclude seeded exceptions. **Units present** counts confirmed required units separately from extras, known shortages, wrong types and unverified units.
- **Print / save PDF** uses browser printing to include the report and photos. **Download JSON** includes structured results, inventory, pins, findings, workflow histories and photo metadata. For project-level proposal totals, use the separate management exports.
- **CSV** is available for outstanding work, change requests, rooms and proposals. CSV includes text and counts where applicable. Use the printable reports to retain photo previews.

## Try the defect lifecycle

In **A-201**, use check **A7**. A double wall outlet counts as one assembly. Mark G01–G04 present, G05 missing and G06 unable to verify. Explain the discrepancy, complete the linked defect with an S2 rating and add a before photo. Save the inspection and start a return visit. Report the repaired G05 with an after photo. For verified closure, confirm all six positions and record a different verifier and a verification note. Compare the visits in the round report and find the verified defect under **Closed**.

## Storage and troubleshooting

- Inspections, photos, change decisions and proposal groups are stored in IndexedDB in the browser profile where they were entered. Baselines keep separate data. Clearing site data or ending a private session can remove saved work. Export relevant records before clearing data.
- Keep real project plans, names and evidence in an authorised environment. The public app supports local demonstration approvals only. It has no shared project database, staff sign-in or authority to approve expenditure, compliance or occupancy.
- Wait for a saved or draft recovery message before reloading. A return visit requires a committed inspection. If an edit is missing from a report, save the inspection and refresh the relevant report or register.
- If a camera or microphone is unavailable, check the browser permissions and use manual room entry or typed notes. The app loads its schedules and drawings from the site, so open it with connectivity.

## Project and development

The app is plain HTML, CSS and JavaScript served by GitHub Pages. The scanner fallback is bundled locally. To preview from the project directory, run `python -m http.server 8000 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8000/). The live demo uses HTTPS for device permissions.

The project workspace keeps the product requirements, scoring rules, data model, build record and field acceptance protocol under `spec/`. The private service design is described there separately.

[GitHub repository](https://github.com/brentrichards/hospital-handover-poc) · [B01 schedule](examples/hospital.json) · [B02 schedule](examples/hospital-b02.json)
