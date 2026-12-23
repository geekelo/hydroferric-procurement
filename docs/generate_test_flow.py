#!/usr/bin/env python3
"""Generate the Hydroferric Requisitions movie-style test flow PDF."""

from pathlib import Path

from reportlab.lib.colors import Color, HexColor, white
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    CondPageBreak,
    Image,
    KeepTogether,
    ListFlowable,
    ListItem,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
LOGO = ROOT / "src" / "assets" / "logo.png"
OUT = ROOT / "docs" / "Hydroferric-Requisitions-Test-Flow.pdf"

NAVY = HexColor("#16324f")
INK = HexColor("#1c2833")
MUTED = HexColor("#5b6b78")
RED = HexColor("#d12323")
TEAL = HexColor("#0f6e6b")
CREAM = HexColor("#f4f7fa")
LINE = HexColor("#d5dee6")
GOLD = HexColor("#b8860b")
PALE_TEAL = HexColor("#e7f3f2")
PALE_RED = HexColor("#fdecec")
PALE_GOLD = HexColor("#f8f1de")


def styles():
    base = getSampleStyleSheet()
    return {
        "cover_kicker": ParagraphStyle(
            "cover_kicker", fontName="Times-Bold", fontSize=10, leading=13,
            textColor=GOLD, alignment=TA_CENTER, tracking=1.2, spaceAfter=8,
        ),
        "cover_title": ParagraphStyle(
            "cover_title", fontName="Times-Bold", fontSize=28, leading=32,
            textColor=white, alignment=TA_CENTER, spaceAfter=8,
        ),
        "cover_sub": ParagraphStyle(
            "cover_sub", fontName="Times-Italic", fontSize=13, leading=17,
            textColor=HexColor("#d5dee6"), alignment=TA_CENTER, spaceAfter=6,
        ),
        "cover_meta": ParagraphStyle(
            "cover_meta", fontName="Times-Roman", fontSize=10, leading=14,
            textColor=HexColor("#c5d7e8"), alignment=TA_CENTER,
        ),
        "h1": ParagraphStyle(
            "h1", fontName="Times-Bold", fontSize=18, leading=22,
            textColor=NAVY, spaceBefore=4, spaceAfter=8,
        ),
        "h2": ParagraphStyle(
            "h2", fontName="Times-Bold", fontSize=13.5, leading=17,
            textColor=NAVY, spaceBefore=10, spaceAfter=6,
        ),
        "h3": ParagraphStyle(
            "h3", fontName="Times-Bold", fontSize=11.5, leading=14,
            textColor=TEAL, spaceBefore=8, spaceAfter=4,
        ),
        "slug": ParagraphStyle(
            "slug", fontName="Times-Bold", fontSize=10, leading=13,
            textColor=RED, spaceBefore=2, spaceAfter=3,
        ),
        "body": ParagraphStyle(
            "body", fontName="Times-Roman", fontSize=10, leading=13.5,
            textColor=INK, alignment=TA_JUSTIFY, spaceAfter=6,
        ),
        "body_left": ParagraphStyle(
            "body_left", fontName="Times-Roman", fontSize=10, leading=13.5,
            textColor=INK, alignment=TA_LEFT, spaceAfter=6,
        ),
        "cast": ParagraphStyle(
            "cast", fontName="Times-Italic", fontSize=9.5, leading=12.5,
            textColor=MUTED, spaceAfter=6,
        ),
        "label": ParagraphStyle(
            "label", fontName="Times-Bold", fontSize=8, leading=10,
            textColor=NAVY, spaceAfter=1,
        ),
        "beat": ParagraphStyle(
            "beat", fontName="Times-Roman", fontSize=9.2, leading=12.2,
            textColor=INK, alignment=TA_LEFT,
        ),
        "small": ParagraphStyle(
            "small", fontName="Times-Roman", fontSize=8.5, leading=11.2,
            textColor=INK,
        ),
        "th": ParagraphStyle(
            "th", fontName="Times-Bold", fontSize=8, leading=10.5, textColor=white,
        ),
        "td": ParagraphStyle(
            "td", fontName="Times-Roman", fontSize=8, leading=10.5, textColor=INK,
        ),
        "footer": ParagraphStyle(
            "footer", fontName="Times-Roman", fontSize=8, leading=10, textColor=MUTED,
        ),
        "check": ParagraphStyle(
            "check", fontName="Times-Roman", fontSize=9.5, leading=13, textColor=INK, leftIndent=8,
        ),
    }


S = styles()


def header_footer(canvas, doc):
    canvas.saveState()
    if doc.page == 1:
        canvas.restoreState()
        return
    canvas.setFillColor(NAVY)
    canvas.rect(0, A4[1] - 12 * mm, A4[0], 12 * mm, fill=1, stroke=0)
    canvas.setFillColor(white)
    canvas.setFont("Times-Bold", 8)
    canvas.drawString(16 * mm, A4[1] - 7.6 * mm, "HYDROFERRIC REQUISITIONS")
    canvas.setFont("Times-Roman", 8)
    canvas.drawRightString(A4[0] - 16 * mm, A4[1] - 7.6 * mm, "TEST FLOW  ·  A FULL-CAST REHEARSAL")
    canvas.setFillColor(LINE)
    canvas.rect(0, 0, A4[0], 12 * mm, fill=1, stroke=0)
    canvas.setFillColor(MUTED)
    canvas.setFont("Times-Roman", 8)
    canvas.drawString(16 * mm, 5 * mm, "Action  ·  What to expect  ·  Relevance")
    canvas.drawRightString(A4[0] - 16 * mm, 5 * mm, f"Page {doc.page}")
    canvas.restoreState()


def cover_page(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.rect(0, 0, A4[0], A4[1], fill=1, stroke=0)
    canvas.setFillColor(RED)
    canvas.rect(0, A4[1] - 8 * mm, A4[0], 8 * mm, fill=1, stroke=0)
    canvas.setFillColor(GOLD)
    canvas.rect(0, 0, A4[0], 8 * mm, fill=1, stroke=0)
    canvas.restoreState()
    header_footer(canvas, doc)


def P(text, style="body"):
    return Paragraph(text, S[style])


def table(headers, rows, col_widths):
    head = [Paragraph(h, S["th"]) for h in headers]
    data = [head]
    for row in rows:
        data.append([Paragraph(str(cell), S["td"]) for cell in row])
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), white),
        ("BACKGROUND", (0, 1), (-1, -1), CREAM),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CREAM, white]),
        ("GRID", (0, 0), (-1, -1), 0.3, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def beat(number, actor, action, expect, relevance):
    label = Paragraph(f"BEAT {number}  ·  {actor}", S["label"])
    rows = [
        [Paragraph("ACTION", S["label"]), Paragraph(action, S["beat"])],
        [Paragraph("EXPECT", S["label"]), Paragraph(expect, S["beat"])],
        [Paragraph("RELEVANCE", S["label"]), Paragraph(relevance, S["beat"])],
    ]
    inner = Table(rows, colWidths=[24 * mm, 146 * mm])
    inner.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, 0), PALE_TEAL),
        ("BACKGROUND", (0, 1), (0, 1), PALE_GOLD),
        ("BACKGROUND", (0, 2), (0, 2), PALE_RED),
        ("BACKGROUND", (1, 0), (1, 0), HexColor("#f3faf9")),
        ("BACKGROUND", (1, 1), (1, 1), HexColor("#fbf8ef")),
        ("BACKGROUND", (1, 2), (1, 2), HexColor("#fff7f7")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("BOX", (0, 0), (-1, -1), 0.4, LINE),
        ("LINEBELOW", (0, 0), (-1, -2), 0.3, LINE),
    ]))
    return KeepTogether([label, inner, Spacer(1, 7)])


def scene(slug, title, cast, intro, beats):
    block = [
        CondPageBreak(55 * mm),
        P(slug, "slug"),
        P(title, "h2"),
        P(cast, "cast"),
        P(intro, "body"),
    ]
    block.extend(beats)
    return block


CAST = [
    ["Adaeze Okonkwo", "HOD / requester", "Projects", "adaeze.okonkwo@hydroferric.example", "Raises the request, files documents, makes payment requests, records execution dates, closes the request."],
    ["Ibrahim Musa", "Reviewer", "Operations", "ibrahim.musa@hydroferric.example", "Reviews assigned stages and request decisions. Can raise his own request."],
    ["Funmilayo Adeyemi", "Approver", "Executive", "funmilayo.adeyemi@hydroferric.example", "Approves requests and quotations. Issues the purchase order by approving the recommendation."],
    ["Chinedu Okafor", "Procurement", "Procurement", "chinedu.okafor@hydroferric.example", "Collects quotations, recommends a supplier, manages suppliers."],
    ["Ngozi Eze", "Project verifier", "Projects", "ngozi.eze@hydroferric.example", "Confirms delivery evidence. Can raise a request of her own."],
    ["Tunde Bakare", "Accounts", "Finance", "tunde.bakare@hydroferric.example", "Schedules, returns, pays and disburses. Adds another schedule on accepted payment requests."],
    ["Kemi Lawal", "Accounts officer", "Finance", "kemi.lawal@hydroferric.example", "Same desk as Tunde, with schedule privileges turned off. Used to test privilege limits."],
    ["Yusuf Danladi", "MD", "Executive", "yusuf.danladi@hydroferric.example", "Sees every department, flags records, sees Activity and the request Timeline, deletes payments."],
    ["Amaka Nwosu", "Site admin", "Administration", "amaka.nwosu@hydroferric.example", "Manages people, privileges, policy and backup. Sees Timeline. Can act across desks."],
]


def build():
    story = []

    # Cover
    story.append(Spacer(1, 38 * mm))
    if LOGO.exists():
        img = Image(str(LOGO), width=28 * mm, height=28 * mm)
        img.hAlign = "CENTER"
        story.append(img)
        story.append(Spacer(1, 8 * mm))
    story.append(P("HYDROFERRIC LIMITED", "cover_kicker"))
    story.append(P("Requisitions Test Flow", "cover_title"))
    story.append(P("A movie in which every officer plays a part<br/>until every feature has been tested.", "cover_sub"))
    story.append(Spacer(1, 8 * mm))
    story.append(P("Each beat names the action, what to expect, and why the step matters.", "cover_meta"))
    story.append(Spacer(1, 4 * mm))
    story.append(P("Password for every seeded officer: Hydroferric#2026", "cover_meta"))
    story.append(P("Live stage: https://hydroferric-procurement.vercel.app", "cover_meta"))
    story.append(P("23 December 2026", "cover_meta"))
    story.append(PageBreak())

    # How to use
    story.append(P("How to watch this rehearsal", "h1"))
    story.append(P(
        "Treat this document as a shooting script. Sign in as the officer named in the beat, "
        "carry out the action, then check the expected result before the next officer takes the stage. "
        "Keep one main request alive from Act I to the credits. Use the side pictures for return, "
        "abandon, flag and privilege tests so the main picture can finish as Completed.",
        "body",
    ))
    story.append(P("Stage directions", "h2"))
    story.append(P("1. Open the live site, or a local copy if your tester lead gives you one. Sign in with the officer email and the shared password.", "body_left"))
    story.append(P("2. Sign out from the name menu in the top bar before the next officer enters.", "body_left"))
    story.append(P("3. Write down the request number, payment-request numbers and payment numbers as they appear. Later beats refer to them as PR, PRQ and PAY.", "body_left"))
    story.append(P("4. Keep a few small PDF or image files ready. Document stages, quotations and disbursement receipts all need a file.", "body_left"))
    story.append(P("5. After every important action, open History on the request. The MD and the site admin also open Timeline on the same request.", "body_left"))
    story.append(P("6. A closed request stays closed. Payment work that belongs to a recurrent schedule can still continue after close.", "body_left"))

    story.append(P("The company", "h1"))
    story.append(P("Nine officers. One password. Each person sees a different desk.", "body"))
    story.append(table(
        ["Officer", "Part", "Email", "Plays"],
        [[c[0], c[1], c[3], c[4]] for c in CAST],
        [32 * mm, 28 * mm, 52 * mm, 58 * mm],
    ))
    story.append(Spacer(1, 6))
    story.append(P(
        "Home desks: Adaeze and Chinedu land on Projects. Ibrahim, Funmilayo and Ngozi land on Desk. "
        "Tunde and Kemi land on Scheduled payments. Yusuf and Amaka land on Reports.",
        "body",
    ))

    story.append(P("Picture plan", "h2"))
    story.append(table(
        ["Picture", "Purpose", "Lead"],
        [
            ["Main picture", "Raise, approve, source, pay in part, record execution dates, complete.", "Adaeze"],
            ["Side picture B", "Return a request, then resubmit.", "Adaeze and Ibrahim"],
            ["Side picture C", "Abandon a request without the three execution dates.", "Adaeze"],
            ["Side picture D", "Return a payment request, resend it, then archive a second return.", "Tunde and Adaeze"],
            ["Side picture E", "Flag a request, ask for a flag, send an Edit Request.", "Yusuf, Adaeze, Amaka"],
            ["Side picture F", "Kemi’s limited accounts desk.", "Kemi and Amaka"],
        ],
        [32 * mm, 108 * mm, 30 * mm],
    ))

    # ACT I
    story.append(P("ACT I  ·  HOUSE LIGHTS", "h1"))
    story.append(P("The company signs in. Each officer finds the desk that belongs to the part.", "body"))

    story.extend(scene(
        "SCENE 1  ·  INT. SIGN-IN  ·  DAY",
        "The wrong key, then the right key",
        "On set: Adaeze, then each officer in turn.",
        "The first test is the door. A bad password stays outside. A good password opens the officer’s own desk.",
        [
            beat("1.1", "ANY TESTER",
                 "Open the site. Enter Adaeze’s email and a wrong password. Submit.",
                 "The page stays on Officer Sign In. A message says the email or password is incorrect.",
                 "Stops strangers, and proves the sign-in check is alive before any request is raised."),
            beat("1.2", "ADAEZE",
                 "Sign in with adaeze.okonkwo@hydroferric.example and Hydroferric#2026.",
                 "Adaeze lands on Projects. The top bar shows her name and the HOD badge. The menu shows Desk, Projects, Requests, Notifications, Comments, Flagged and Reports.",
                 "Confirms the department desk and the HOD part."),
            beat("1.3", "IBRAHIM, THEN FUNMILAYO, THEN NGOZI",
                 "Sign in as each approving officer.",
                 "Each lands on Desk, with PENDING and DONE tabs. Quotations and payment menus stay off this desk.",
                 "Approvers work from a decision queue. Their part is to decide, then leave the rest of the chain to others."),
            beat("1.4", "TUNDE",
                 "Sign in as Tunde Bakare.",
                 "He lands on Scheduled payments. The Account menu shows Payment requests, Requests, Scheduled payments, Disbursements and Reports.",
                 "Accounts is the paying desk. Payment requests waiting on accounts carry a badge."),
            beat("1.5", "YUSUF, THEN AMAKA",
                 "Sign in as the MD, then as the site admin.",
                 "Both land on Reports. Both see Activity. Amaka also sees Users and Roles, Payment requests and Disbursements.",
                 "Oversight sits above the chain. Timeline on a request is for these two parts only."),
            beat("1.6", "KEMI",
                 "Sign in as Kemi Lawal.",
                 "She is on the accounts desk. Schedule creation is limited by her privileges. Note what she can and cannot open; Scene 22 returns to her.",
                 "Privileges can narrow a role. The test proves a person is more than a job title."),
        ],
    ))

    # ACT II
    story.append(P("ACT II  ·  THE REQUEST IS BORN", "h1"))
    story.append(P("Adaeze raises the main picture. Documents and stages come before approval.", "body"))

    story.extend(scene(
        "SCENE 2  ·  INT. PROJECTS  ·  DAY",
        "A project, and the Uncategorized shelf",
        "On set: Adaeze. Watching: Amaka.",
        "Requests live on a project. A request with no other home sits in Uncategorized Requests.",
        [
            beat("2.1", "ADAEZE",
                 "Open Projects. Create a project named Test Yard Works, code TYW, with a budget. Save.",
                 "The project appears in the list. Adaeze can open it and later edit a project she created.",
                 "Gives the main picture a home and a budget against which cost can be read."),
            beat("2.2", "ADAEZE",
                 "Start a new request. Leave the project as Uncategorized Requests if that choice is offered, then cancel. Start again and choose Test Yard Works.",
                 "Uncategorized Requests is present. Test Yard Works can be chosen.",
                 "Proves both filing paths: a named project, and the shelf for requests with no other project."),
        ],
    ))

    story.extend(scene(
        "SCENE 3  ·  INT. NEW REQUEST  ·  DAY",
        "Save first, submit later",
        "On set: Adaeze.",
        "A request is saved before it is sent. Initiating documents come after the save.",
        [
            beat("3.1", "ADAEZE",
                 "Create the main picture: title Yard hose kit, department Projects, project Test Yard Works, urgency High, vessel Kaduna clarifier 2, a justification, one line such as 10 pcs hose at 2500. Attach a file. Click Save.",
                 "The request opens with a number such as PR-2026-00xx. Status is Saved. History records the save. Submit is available.",
                 "A saved request can still be edited. The number is the name of the picture from here on."),
            beat("3.2", "ADAEZE",
                 "Click Edit request. Change the justification. Save.",
                 "The new justification shows on the request.",
                 "Direct edit stays open while the request is still saved or returned."),
            beat("3.3", "ADAEZE",
                 "Try Submit before any initiating document is filed and the first stage is approved.",
                 "Submit stays blocked, or a notice asks for the initiating documents and stage approval.",
                 "The first stage is the gate. Approval of the request waits on those documents."),
        ],
    ))

    story.extend(scene(
        "SCENE 4  ·  INT. DOCUMENT WORKFLOW  ·  DAY",
        "Stage 1, a new stage, assignment, accept and approve",
        "On set: Adaeze files and assigns. Ibrahim reviews.",
        "Each request starts with Request initiating documents. Later stages are added with NEW STAGE. The creator assigns an officer. That officer accepts or rejects each file, then approves or disapproves the stage.",
        [
            beat("4.1", "ADAEZE",
                 "On the request, file a document on Request initiating documents.",
                 "The file appears as Pending review. View and download work.",
                 "The stage cannot be decided until every filed document has been reviewed."),
            beat("4.2", "ADAEZE",
                 "Assign Ibrahim Musa for approval on that stage.",
                 "The stage shows Assigned for approval, with Ibrahim’s name.",
                 "The creator names who decides the stage. The assigned officer then owns the review."),
            beat("4.3", "IBRAHIM",
                 "Open Desk. Open the waiting stage. Accept the document. Click Approve stage.",
                 "The document shows Accepted. The stage shows approved. Desk DONE records the review. Adaeze’s request History records the approval.",
                 "Document review and stage decision are two steps. Both belong in History."),
            beat("4.4", "ADAEZE",
                 "Click NEW STAGE. Name it Quotation pack. Describe it. Create.",
                 "The new stage appears and is locked. It can be reordered. Stage 1 stays in place.",
                 "Later evidence — quotation, waybill, invoice — lives on stages the creator adds."),
            beat("4.5", "ADAEZE THEN IBRAHIM",
                 "File a quotation file on Quotation pack. Assign Ibrahim. Ibrahim accepts the file and approves the stage. If an Approved cost field appears on a quotation stage, enter 25000.",
                 "The stage is approved. If the stage contains a quotation, approved cost fills from that amount, or from the figure entered on the stage. History records the fill.",
                 "Approved cost is the figure later payment progress is measured against."),
            beat("4.6", "ADAEZE",
                 "Add two more stages for later acts: Waybill / permission to execute, and Final invoice. Leave them open for now, or file and approve them when those acts arrive. Assign Funmilayo or Ngozi on at least one later stage so more than one reviewer is used.",
                 "The stages sit in order. Only the open stage takes new files until it is approved.",
                 "Execution dates later ask for the approved stage that matches start, end and close."),
            beat("4.7", "ADAEZE",
                 "Submit the request.",
                 "Status moves to In approval. The request appears on the reviewer’s Desk.",
                 "Submit starts the approval chain. Saved work becomes a live requisition."),
        ],
    ))

    # ACT III
    story.append(P("ACT III  ·  THE CHAIN DECIDES", "h1"))
    story.append(P("Review, return, resubmit, approve. Then procurement takes the quotation.", "body"))

    story.extend(scene(
        "SCENE 5  ·  INT. SIDE PICTURE B  ·  DAY",
        "Return, edit, resubmit",
        "On set: Adaeze raises a second request. Ibrahim returns it. Adaeze repairs it.",
        "Keep this picture separate so the main picture can continue.",
        [
            beat("5.1", "ADAEZE",
                 "Save and submit a second request, title Side picture B — return test, with initiating documents approved as in Scene 4.",
                 "The request is In approval.",
                 "Gives the chain something it can send back."),
            beat("5.2", "IBRAHIM",
                 "Open the request from Desk. Return it with a comment of at least a few words.",
                 "Status is Returned. Adaeze sees the notice: edit and resubmit. History records the return.",
                 "A return is a repair loop. The approval chain starts again after resubmit."),
            beat("5.3", "ADAEZE",
                 "Edit the returned request, answer the comment, Save and submit.",
                 "Status returns to In approval.",
                 "The creator can still edit a returned request directly."),
        ],
    ))

    story.extend(scene(
        "SCENE 6  ·  INT. APPROVAL DESK  ·  DAY",
        "The main picture is approved",
        "On set: Ibrahim, Funmilayo, Yusuf if the amount requires the MD.",
        "Each pending level shows Your Decision: Approve level, Return, Reject. The requester cannot approve her own request.",
        [
            beat("6.1", "IBRAHIM",
                 "Open the main picture from Desk. Approve the review level with a short comment.",
                 "The decision is recorded. The next level appears for Funmilayo if policy requires it. Desk DONE lists Ibrahim’s decision.",
                 "Review checks scope and cost before the approver signs."),
            beat("6.2", "FUNMILAYO",
                 "Approve the request level.",
                 "Status becomes Approved. A notice tells procurement to collect at least two quotations. History records the approval.",
                 "Approval opens sourcing. The purchase order still waits on a recommended quotation."),
            beat("6.3", "ADAEZE",
                 "Open the approved request. Confirm Edit request is gone, and Edit Request is offered if the request can no longer be edited directly.",
                 "Direct edit is closed. An Edit Request can be sent later; Scene 20 tests that path.",
                 "After approval, detail changes go through the MD and the site admin."),
        ],
    ))

    story.extend(scene(
        "SCENE 7  ·  INT. PROCUREMENT  ·  DAY",
        "Two quotations, a recommendation, an order",
        "On set: Chinedu sources. Funmilayo approves the quotation.",
        "Procurement records offers, recommends one, and the designated approver issues the purchase order by approving.",
        [
            beat("7.1", "CHINEDU",
                 "Open the main picture. Record two quotations from active suppliers, with reference, amount, delivery terms and a file if asked.",
                 "Both offers appear on the Quotations board. Status is Sourcing.",
                 "Two offers make the comparison real."),
            beat("7.2", "CHINEDU",
                 "Select one quotation, write why, Send recommendation.",
                 "Status becomes With approver. Funmilayo sees the quotation on Desk.",
                 "The recommendation is a decision request, with a written reason."),
            beat("7.3", "FUNMILAYO",
                 "Approve and issue order.",
                 "A purchase order number appears. Status is Order issued. History records the approval and the order.",
                 "The order is born from quotation approval."),
            beat("7.4", "ADAEZE",
                 "On the request, enter or update Approved cost if it is still empty. Save.",
                 "Approved cost shows in the cost figures. History records Approved cost entered or updated.",
                 "The creator owns this figure after it is filled."),
            beat("7.5", "CHINEDU",
                 "Open Suppliers if the menu allows. Confirm the suppliers used on the quotations are listed. Add a supplier if the picture needs a new vendor.",
                 "Supplier profiles open. Bank details later fill a payment request when that vendor is chosen.",
                 "Payment requests reuse vendor and bank details."),
        ],
    ))

    # ACT IV
    story.append(P("ACT IV  ·  MONEY MOVES", "h1"))
    story.append(P("Payment requests, accounts, schedules, paying, disbursement. The request becomes partly paid.", "body"))

    story.extend(scene(
        "SCENE 8  ·  INT. REQUEST  ·  DAY",
        "Adaeze makes a payment request",
        "On set: Adaeze. Watching: Tunde, whose Payment requests badge should rise.",
        "A payment request sits on the requisition. It is separate from the document stages.",
        [
            beat("8.1", "ADAEZE",
                 "On the main picture click Make payment request. Enter a part amount less than approved cost, choose Part payment, give a reason, say whether the invoice is approved and name the stage if yes, choose or type the vendor, enter bank details, set an expected date, add a note. Submit.",
                 "A number such as PRQ-2026-00xx appears as Pending. History records Payment request made. Tunde is notified.",
                 "This is the start of the paying flow. Part payment is required so later status can become Partly paid."),
            beat("8.2", "ADAEZE",
                 "Make a second payment request on the same request, then delete it while it is still pending.",
                 "Delete is offered only while pending. After delete, the item leaves the list. History records the deletion.",
                 "A mistaken request can be withdrawn before accounts acts."),
        ],
    ))

    story.extend(scene(
        "SCENE 9  ·  INT. ACCOUNTS  ·  DAY",
        "Open, return, resend, schedule",
        "On set: Tunde and Adaeze. Side picture D uses a spare payment request.",
        "Pending payment requests sit on the Open tab. Scheduled ones move to Accepted. Returned ones sit on Returned.",
        [
            beat("9.1", "TUNDE",
                 "Open Payment requests. Confirm the Open tab lists the pending PRQ. Open the request from the number.",
                 "Open count includes the new request. Returned and Accepted tabs are also present.",
                 "Accounts works from this queue. The badge is the waiting count."),
            beat("9.2", "ADAEZE THEN TUNDE",
                 "On side picture D, Adaeze makes a payment request. Tunde clicks Return and writes a reason.",
                 "The PRQ moves to Returned. Adaeze sees the reason.",
                 "Accounts can send a payment request back without killing the requisition."),
            beat("9.3", "ADAEZE",
                 "On the returned PRQ click Resend.",
                 "It returns to Pending and to the Open tab.",
                 "The creator can repair and send again."),
            beat("9.4", "ADAEZE THEN TUNDE",
                 "Make another payment request on side picture D. Tunde returns it. Adaeze archives it.",
                 "The archived item leaves the live Returned list.",
                 "A returned request the creator will not pursue can be archived."),
            beat("9.5", "TUNDE",
                 "On the main picture, Schedule the pending part-payment PRQ as One-off, with a payment date. Save.",
                 "The PRQ becomes Scheduled. A payment number PAY-… is created. The item leaves Open and appears on Accepted. Scheduled payments lists it. History records Payment request scheduled.",
                 "Scheduling accepts the request and creates the linked payment."),
            beat("9.6", "TUNDE",
                 "On Accepted, click Add another schedule on that PRQ.",
                 "The request opens and the Make payment request flow starts, titled Add another schedule, with vendor and amount prefilled. Saving creates a new pending PRQ under the same request. History records Another schedule added.",
                 "A scheduled request can start a further payment without a new requisition."),
            beat("9.7", "TUNDE",
                 "Schedule the new PRQ as Recurrent, for example every week on a chosen weekday, or monthly on a date. Prefer a next date after today so a later instance can appear.",
                 "The recurrent PRQ is Scheduled and Accepted. Schedule text shows the repeat rule.",
                 "Recurrent payment is the path that continues after the request is closed."),
        ],
    ))

    story.extend(scene(
        "SCENE 10  ·  INT. PAYING ROOM  ·  DAY",
        "Paying, the spreadsheet, disbursement, part-paid status",
        "On set: Tunde.",
        "A scheduled payment is marked Paying, exported, then disbursed with a success receipt. The system records the bank transfer. It does not execute it.",
        [
            beat("10.1", "TUNDE",
                 "Open Scheduled payments. Filter the payment window if needed. Select the one-off payment. Click Paying.",
                 "The item moves to the Paying tab. Status is Paying / Processing. A spreadsheet named hydroferric-paying-YYYY-MM-DD.xlsx downloads.",
                 "Paying is the batch step. The file is the accounts working list."),
            beat("10.2", "TUNDE",
                 "On Paying, click Disbursed. Enter the date, amount and success receipt. Bank reference may be left blank. Save disbursement.",
                 "The payment is Disbursed. Amount paid rises. Scheduled Payments falls. The request status becomes Partly paid in progress if approved cost is not yet covered. History records the confirmation and the status change.",
                 "Disbursement is the recorded proof of payment. Partial pay must show as partly paid."),
            beat("10.3", "TUNDE",
                 "Open Disbursements. Open the payment record. Open the request from it.",
                 "The disbursement is listed. The request still shows the payment request as disbursed, with the receipt.",
                 "Accounts can find paid work from the disbursement list."),
            beat("10.4", "ADAEZE",
                 "Open the main picture. Read the cost figures: Approved cost, Scheduled Payments, Amount paid.",
                 "Amount paid matches the disbursement. Job status buttons are available to the creator while the request is open.",
                 "The creator sees money against the approved cost before closing."),
        ],
    ))

    # ACT V
    story.append(P("ACT V  ·  EXECUTION AND CLOSE", "h1"))
    story.append(P("Three dates. Then the creator closes. Completing needs the dates. Abandoning fills the closed date.", "body"))

    story.extend(scene(
        "SCENE 11  ·  INT. REQUEST  ·  DAY",
        "Start, end and closed dates for execution",
        "On set: Adaeze. Accounts or the site admin may also record these dates.",
        "Each date opens a popup: the date, and the approved stage that supports it.",
        [
            beat("11.1", "ADAEZE",
                 "If Waybill / permission to execute is not yet approved, file, assign, accept and approve it. Then on Start date for execution click Add. Enter the date. Choose the stage where the purchase order, waybill or permission to execute was approved. Save.",
                 "The start date and stage name show on the card. History records Start date for execution recorded.",
                 "Start of execution is tied to the permission that allowed the work."),
            beat("11.2", "ADAEZE",
                 "Approve a confirmation stage if needed. Add End date for execution, with the stage where execution was confirmed and approved.",
                 "The end date and stage show. History records the end date.",
                 "End of execution is tied to confirmation, not to a typed note alone."),
            beat("11.3", "ADAEZE OR TUNDE",
                 "Approve Final invoice if needed. Add Closed date for execution. The date label is Date of final payment. Choose the stage where the final invoice for payment was approved.",
                 "The closed date and stage show. History records the closed date.",
                 "Close of execution is tied to the final invoice and the date of final payment."),
            beat("11.4", "ADAEZE",
                 "Open Close request before all three dates are filled, on a spare request that has none of them. Answer the questions, tick understanding, choose Completing.",
                 "Close stays disabled, or the form says the start, end and closed dates must be filled before completing or closing. Abandoning remains possible.",
                 "A completed close is a statement that execution started, ended and was paid. The dates are the proof."),
        ],
    ))

    story.extend(scene(
        "SCENE 12  ·  INT. SIDE PICTURE C  ·  DAY",
        "Abandon without the three dates",
        "On set: Adaeze.",
        "A request that will not finish can still be closed as Abandoned.",
        [
            beat("12.1", "ADAEZE",
                 "Raise a short request, or use a leftover open request. Leave execution dates empty. Close request. Answer the questions. Tick understanding. Choose Abandoning. Add a note. Close.",
                 "Status becomes Abandoned. Edit status is Closed. The closed date for execution is filled with the date of close. The request cannot be reopened.",
                 "Abandoning still records a closed date, taken from the day of close."),
        ],
    ))

    story.extend(scene(
        "SCENE 13  ·  INT. MAIN PICTURE  ·  DAY",
        "The creator completes the request",
        "On set: Adaeze. Watching: Yusuf and Amaka on Timeline.",
        "Close asks four things, then the outcome. Once closed, the request cannot be reopened.",
        [
            beat("13.1", "ADAEZE",
                 "On the main picture click Close request. Answer Has all payment been made? Answer Has the request been fully executed and confirmed? If yes, select the approved confirmation stages. Tick the understanding line. Choose Completing. Add a note. Close.",
                 "Status is Completed. Edit status is Closed. A notice says the request cannot be reopened. History records Request closed as Completed. Direct edit is blocked with Edit status is Closed.",
                 "The creator, and only the creator, closes. Completing is the happy ending of the main picture."),
            beat("13.2", "ADAEZE",
                 "Try to edit, submit, change job status, or add a new stage.",
                 "Those actions stay locked. Payment requests already on the request remain visible.",
                 "Close freezes the requisition. It does not erase the payment trail."),
            beat("13.3", "YUSUF THEN ADAEZE",
                 "Yusuf opens the closed request and reads Timeline. Adaeze opens the same request.",
                 "Yusuf sees Timeline with every action, including payments. Adaeze sees History. Timeline is absent for the HOD.",
                 "MD and site admin get the full timeline. Other officers still have History."),
        ],
    ))

    story.extend(scene(
        "SCENE 14  ·  INT. AFTER THE CREDITS OF THE REQUEST  ·  LATER DAY",
        "Recurrent payment after close, and another schedule",
        "On set: Tunde. Watching: Yusuf.",
        "If the closed request still has a recurrent payment, each new instance is added under that payment request, under the heading Added after Request was Closed.",
        [
            beat("14.1", "TUNDE",
                 "When the next recurrent date arrives, or after the workspace refreshes on that date, open the closed main picture.",
                 "A new PRQ appears under Added after Request was Closed. History records Recurrent payment instance created after close. Yusuf sees the same line on Timeline.",
                 "Closing the request does not stop a live recurrent schedule. The new instance is labelled as after-close work."),
            beat("14.2", "TUNDE",
                 "Schedule, pay and disburse that after-close instance if it is due. Use Add another schedule on an accepted PRQ if a further payment is needed.",
                 "Payment actions still work on the closed request, unless the request is flagged or archived. The new payment sits under the request. History and Timeline record each action.",
                 "Accounts can finish money that was already promised, and can add another schedule from an accepted request."),
            beat("14.3", "TUNDE",
                 "On a recurrent series whose current instance date is still in the future, use Change schedule or Stop recurrent.",
                 "Change is allowed only before the current instance date. Stop prevents a further instance.",
                 "The schedule can be corrected or ended before the next due date."),
            beat("14.4", "YUSUF OR AMAKA",
                 "Open a disbursed payment request and Delete payment.",
                 "The payment is marked deleted. The payment request says who deleted it. History records the deletion.",
                 "Only the MD or the site admin can delete a payment after it exists."),
        ],
    ))

    # ACT VI
    story.append(P("ACT VI  ·  CONVERSATION, FLAGS AND OVERSIGHT", "h1"))
    story.append(P("Comments, flags, edit requests, notifications, reports, administration.", "body"))

    story.extend(scene(
        "SCENE 15  ·  INT. REQUEST  ·  DAY",
        "History comments and the Comments desk",
        "On set: Adaeze, Ibrahim, Yusuf.",
        "History sits beside Comments. A comment can be closed, hidden and archived.",
        [
            beat("15.1", "IBRAHIM",
                 "On an open request, add a comment on the document or the request.",
                 "The comment appears. The Comments menu badge rises for people who should see it. Notifications may also appear.",
                 "The chain talks on the record."),
            beat("15.2", "ADAEZE",
                 "Open Comments. Close the comment with a resolution note. Later hide or archive closed comments, including archive by month if offered.",
                 "The comment moves from New comments to Closed, then to Archive.",
                 "The creator keeps the comment desk tidy without losing the trail."),
            beat("15.3", "YUSUF",
                 "Add a comment on a request.",
                 "The comment is marked as MD. History and Timeline keep the leadership mark.",
                 "Leadership notes are visible as leadership notes."),
        ],
    ))

    story.extend(scene(
        "SCENE 16  ·  INT. SIDE PICTURE E  ·  DAY",
        "Flags freeze the request",
        "On set: Adaeze asks. Yusuf flags. Amaka unflags.",
        "A flag locks approval, stages and new stages. Uploads stay open on a flagged stage. Request details stay locked.",
        [
            beat("16.1", "ADAEZE",
                 "On an open request, send a Request flag with a reason.",
                 "The flag request appears for the MD and the site admin on Flagged.",
                 "The creator can ask for a freeze. Only MD and admin grant it."),
            beat("16.2", "YUSUF",
                 "Flag the request, or a stage, or a document, with a note.",
                 "Status shows Flagged. Actions lock. The Flagged count rises. Adaeze can still upload on a flagged stage.",
                 "A flag is a hold, with a written reason."),
            beat("16.3", "AMAKA",
                 "Unflag the request.",
                 "The lock lifts. History records the unflag.",
                 "The hold ends when oversight says so."),
            beat("16.4", "YUSUF OR ADAEZE",
                 "Flag another request and Move to archive, or leave a flagged request until the archive rule is checked with the tester lead.",
                 "Archived flagged work appears on the Flagged archive tab. Actions stay locked.",
                 "Flagged work can leave the live desk."),
        ],
    ))

    story.extend(scene(
        "SCENE 17  ·  INT. SIDE PICTURE E  ·  LATER",
        "Edit Request after direct edit has closed",
        "On set: Adaeze sends. Yusuf or Amaka decides.",
        "When a request can no longer be edited directly, the creator sends an Edit Request. Approval replaces the current details.",
        [
            beat("17.1", "ADAEZE",
                 "On an approved, still-open request, open Edit Request. Change the title. Give a reason. Send Edit Request.",
                 "A notice says the Edit Request is waiting for the MD and the site admin. Current details stay in place.",
                 "The live request stays stable while a change is proposed."),
            beat("17.2", "AMAKA",
                 "Open Flagged. Approve the Edit Request.",
                 "The new title replaces the old one. History records the approval.",
                 "Oversight is the only door for a late detail change."),
            beat("17.3", "ADAEZE THEN YUSUF",
                 "Send a second Edit Request. Yusuf ignores it.",
                 "The current details stay. The Edit Request leaves the waiting list.",
                 "Ignore is a decision. The request is unchanged."),
        ],
    ))

    story.extend(scene(
        "SCENE 18  ·  INT. NOTIFICATIONS AND REPORTS  ·  DAY",
        "The paper trail outside the request",
        "On set: every officer who received a notice. Yusuf and Adaeze on Reports.",
        "Notifications, reports and Activity are how the company sees work beyond one request.",
        [
            beat("18.1", "ANY OFFICER WITH A BADGE",
                 "Open Notifications. Open one notice. Mark notices read if the control is present.",
                 "The notice opens the related request or payment. The unread dot clears.",
                 "The next officer is called to the set by a notice."),
            beat("18.2", "ADAEZE",
                 "Open Reports. Filter requests by keyword, project, status or vessel. Export CSV or Excel if offered.",
                 "Rows match the filters. Adaeze’s department stays locked on her reports.",
                 "The HOD can report her own department’s requests."),
            beat("18.3", "YUSUF",
                 "Open Reports and Activity.",
                 "Reports cover requests, payments and projects across departments. Activity lists actions with officer and time.",
                 "The MD sees the whole company, including the audit trail."),
            beat("18.4", "TUNDE",
                 "Open Reports from the Account menu. Filter payments or invoices.",
                 "Accounts reports open. Payment figures can be checked against the main picture.",
                 "Accounts reports are the money view of the same story."),
        ],
    ))

    story.extend(scene(
        "SCENE 19  ·  INT. ADMINISTRATION  ·  DAY",
        "People, privileges, policy, backup",
        "On set: Amaka. Guest appearance: Kemi.",
        "The site admin owns the company list and the rules of approval.",
        [
            beat("19.1", "AMAKA",
                 "Open Users and Roles. Open Kemi. Confirm schedule privileges are off. Save a harmless title change, then restore the title.",
                 "The person record saves. Kemi’s desk stays limited.",
                 "Privileges are per person, stored as overrides on the role."),
            beat("19.2", "KEMI",
                 "Sign in. Try to create a payment schedule or open a page her privileges deny.",
                 "The denied action is absent or refused. Allowed accounts work still opens.",
                 "A privilege test is a negative test: the missing power is the proof."),
            beat("19.3", "AMAKA",
                 "Open Approval Policy. Read the bands. Leave the live figures as they are unless the tester lead asks for a change.",
                 "Policy shows the approval thresholds used by the chain.",
                 "High-value steps can require the MD. Testers should know the bands before they raise a large request."),
            beat("19.4", "AMAKA",
                 "Open Backup. Download Backup. Do not restore unless the tester lead asks.",
                 "A backup file downloads.",
                 "Restore rewrites the workspace. Download is the safe half of the test."),
            beat("19.5", "AMAKA",
                 "Add a temporary person, sign in as that person if a password is issued, then set the person inactive.",
                 "The new officer can be created. An inactive officer cannot work.",
                 "The company list is live. People can join and leave the desk."),
        ],
    ))

    story.extend(scene(
        "SCENE 20  ·  INT. PHONE AND VISIBILITY  ·  DAY",
        "Small screen, and a request that is not on your desk",
        "On set: Adaeze and Ibrahim.",
        "The same picture must hold on a narrow screen. An officer sees a request only when the rules allow it.",
        [
            beat("20.1", "ADAEZE",
                 "Narrow the browser, or use a phone. Open the menu, a request drawer, and a payment request card.",
                 "The drawer and cards remain usable. Actions stay reachable.",
                 "Site work happens on phones as well as desks."),
            beat("20.2", "IBRAHIM",
                 "Try to open a request he did not raise and was never assigned to, if such a request exists.",
                 "The page says the request is not on his desk, or the request is listed only.",
                 "Visibility is part of the control. A hidden request cannot be decided by the wrong officer."),
            beat("20.3", "ADAEZE",
                 "Sign out from the name menu.",
                 "The Sign in page returns. A later visit needs the password again.",
                 "The session ends when the officer leaves."),
        ],
    ))

    # Credits
    story.append(P("CREDITS  ·  FEATURE CHECKLIST", "h1"))
    story.append(P("Tick each line when the matching beat has been seen. The picture is finished when every line is ticked.", "body"))
    checks = [
        "Sign-in rejects a wrong password and opens the correct desk for each role.",
        "Projects can be created. Uncategorized Requests holds a request with no other project.",
        "A request can be saved, edited, filed, submitted, returned, resubmitted and approved.",
        "Stage 1 and NEW STAGE work. Assignment, Accept, Reject, Approve stage and Disapprove stage work.",
        "A rejected document does not by itself block a stage decision after every file has been reviewed.",
        "Quotations can be recorded, recommended, and approved to issue a purchase order.",
        "Approved cost can be filled from a quotation stage and edited by the creator.",
        "A payment request can be made, deleted while pending, returned, resent, archived and scheduled.",
        "Scheduled payment requests move to Accepted. Add another schedule starts a new payment request.",
        "Scheduled payments, Paying, the paying spreadsheet, Disbursed and Disbursements all work.",
        "A part payment sets the request to partly paid. Amount paid and Scheduled Payments move correctly.",
        "Start, end and closed execution dates can be recorded with an approved stage.",
        "Completing or closing is blocked until those dates are filled. Abandoning fills the closed date with the close date.",
        "Close sets Completed, Paused or Abandoned. Edit status is Closed. The request cannot be reopened.",
        "A recurrent instance after close appears under Added after Request was Closed.",
        "Payment actions after close are recorded in History. MD and site admin see Timeline.",
        "Comments can be added, closed and archived. Notifications reach the next officer.",
        "Flag requests, flags, unflag and flagged archive work. Uploads stay open on a flagged stage.",
        "Edit Request can be sent, approved or ignored.",
        "Reports and Activity match the work done. Privileges can narrow Kemi’s desk.",
        "Users and Roles, Approval Policy and Backup download work. Sign out ends the session.",
    ]
    for line in checks:
        story.append(P(f"[ ]  {line}", "check"))

    story.append(Spacer(1, 8))
    story.append(P("END OF PICTURE", "h2"))
    story.append(P(
        "If a beat fails, write the officer, the request number, the action, what you saw, and what this script said to expect. "
        "That note is the next day’s rewrite. The company stays on set until every part has been played.",
        "body",
    ))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(OUT),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=18 * mm,
        bottomMargin=16 * mm,
        title="Hydroferric Requisitions Test Flow",
        author="Hydroferric Limited",
        subject="Movie-style test script: action, expected result, and relevance for every feature.",
    )
    doc.build(story, onFirstPage=cover_page, onLaterPages=header_footer)
    print(OUT)


if __name__ == "__main__":
    build()
