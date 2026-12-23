#!/usr/bin/env python3
"""Generate the Hydroferric Requisitions high-level flow PDF."""

from pathlib import Path

from reportlab.lib.colors import HexColor, white
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
LOGO = ROOT / "src" / "assets" / "logo.png"
OUT = ROOT / "docs" / "Hydroferric-Requisitions-High-Level-Flow.pdf"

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
PALE_NAVY = HexColor("#e8eef4")


def styles():
    base = getSampleStyleSheet()
    return {
        "cover_kicker": ParagraphStyle(
            "cover_kicker", fontName="Times-Bold", fontSize=10, leading=13,
            textColor=GOLD, alignment=TA_CENTER, spaceAfter=8,
        ),
        "cover_title": ParagraphStyle(
            "cover_title", fontName="Times-Bold", fontSize=26, leading=30,
            textColor=white, alignment=TA_CENTER, spaceAfter=8,
        ),
        "cover_sub": ParagraphStyle(
            "cover_sub", fontName="Times-Italic", fontSize=12.5, leading=16,
            textColor=HexColor("#d5dee6"), alignment=TA_CENTER, spaceAfter=6,
        ),
        "cover_meta": ParagraphStyle(
            "cover_meta", fontName="Times-Roman", fontSize=10, leading=14,
            textColor=HexColor("#c5d7e8"), alignment=TA_CENTER,
        ),
        "h1": ParagraphStyle(
            "h1", fontName="Times-Bold", fontSize=17, leading=21,
            textColor=NAVY, spaceBefore=2, spaceAfter=8,
        ),
        "h2": ParagraphStyle(
            "h2", fontName="Times-Bold", fontSize=13, leading=16,
            textColor=NAVY, spaceBefore=10, spaceAfter=5,
        ),
        "h3": ParagraphStyle(
            "h3", fontName="Times-Bold", fontSize=11, leading=14,
            textColor=TEAL, spaceBefore=7, spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "body", fontName="Times-Roman", fontSize=10, leading=13.4,
            textColor=INK, alignment=TA_JUSTIFY, spaceAfter=6,
        ),
        "body_left": ParagraphStyle(
            "body_left", fontName="Times-Roman", fontSize=10, leading=13.4,
            textColor=INK, alignment=TA_LEFT, spaceAfter=6,
        ),
        "small": ParagraphStyle(
            "small", fontName="Times-Roman", fontSize=8.6, leading=11.2, textColor=INK,
        ),
        "th": ParagraphStyle(
            "th", fontName="Times-Bold", fontSize=8, leading=10.4, textColor=white,
        ),
        "td": ParagraphStyle(
            "td", fontName="Times-Roman", fontSize=8.1, leading=10.6, textColor=INK,
        ),
        "step_n": ParagraphStyle(
            "step_n", fontName="Times-Bold", fontSize=9, leading=11,
            textColor=white, alignment=TA_CENTER,
        ),
        "step_title": ParagraphStyle(
            "step_title", fontName="Times-Bold", fontSize=10, leading=13, textColor=NAVY,
        ),
        "step_body": ParagraphStyle(
            "step_body", fontName="Times-Roman", fontSize=9, leading=12, textColor=INK,
        ),
        "who": ParagraphStyle(
            "who", fontName="Times-Bold", fontSize=8, leading=10, textColor=TEAL,
        ),
        "arrow": ParagraphStyle(
            "arrow", fontName="Times-Bold", fontSize=11, leading=13,
            textColor=GOLD, alignment=TA_CENTER,
        ),
        "branch": ParagraphStyle(
            "branch", fontName="Times-Bold", fontSize=8.5, leading=11, textColor=NAVY,
        ),
        "footer": ParagraphStyle(
            "footer", fontName="Times-Roman", fontSize=8, leading=10, textColor=MUTED,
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
    canvas.drawRightString(A4[0] - 16 * mm, A4[1] - 7.6 * mm, "HIGH-LEVEL FLOW")
    canvas.setFillColor(LINE)
    canvas.rect(0, 0, A4[0], 12 * mm, fill=1, stroke=0)
    canvas.setFillColor(MUTED)
    canvas.setFont("Times-Roman", 8)
    canvas.drawString(16 * mm, 5 * mm, "Request  ·  Reviewer  ·  Accounts")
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


def step(number, title, who, body, tone=PALE_NAVY, continued=False):
    badge = Table(
        [[Paragraph(str(number), S["step_n"])]],
        colWidths=[10 * mm],
        rowHeights=[10 * mm],
    )
    badge.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), NAVY),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    text = [
        Paragraph(title, S["step_title"]),
        Paragraph(who, S["who"]),
        Paragraph(body, S["step_body"]),
    ]
    inner = Table([[badge, text]], colWidths=[14 * mm, 156 * mm])
    inner.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), tone),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (0, 0), 4),
        ("RIGHTPADDING", (0, 0), (0, 0), 2),
        ("LEFTPADDING", (1, 0), (1, 0), 4),
        ("RIGHTPADDING", (1, 0), (1, 0), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("BOX", (0, 0), (-1, -1), 0.4, LINE),
    ]))
    bits = [inner, Spacer(1, 2.2 * mm)]
    if continued:
        bits = [down(), *bits]
    return KeepTogether(bits)


def down():
    return Paragraph("▼", S["arrow"])


def flow_step(number, title, who, body, tone=PALE_NAVY, last=False):
    bits = [step(number, title, who, body, tone)]
    if not last:
        bits.append(down())
    return KeepTogether(bits)


def branch_box(title, rows, tone=PALE_GOLD):
    data = [[Paragraph(title, S["branch"])]]
    for row in rows:
        data.append([Paragraph(row, S["small"])])
    t = Table(data, colWidths=[170 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), tone),
        ("BOX", (0, 0), (-1, -1), 0.4, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, 0), 5),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 6),
        ("TOPPADDING", (0, 1), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -2), 1),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return KeepTogether([t, Spacer(1, 3 * mm)])


def build():
    story = []

    # Cover
    if LOGO.exists():
        story.append(Spacer(1, 28 * mm))
        story.append(Image(str(LOGO), width=62 * mm, height=10.6 * mm))
        story.append(Spacer(1, 10 * mm))
    else:
        story.append(Spacer(1, 42 * mm))
    story.append(P("HYDROFERRIC REQUISITIONS", "cover_kicker"))
    story.append(P("High-Level Flow", "cover_title"))
    story.append(P("From a saved request through review, payment and close.", "cover_sub"))
    story.append(Spacer(1, 8 * mm))
    story.append(P("Request creation  ·  Reviewer  ·  Accounts", "cover_meta"))
    story.append(Spacer(1, 4 * mm))
    story.append(P("Current operating path  ·  December 2026", "cover_meta"))
    story.append(PageBreak())

    # How to read
    story.append(P("How to Read This Flow", "h1"))
    story.append(P(
        "This note follows one requisition from the moment it is saved until the creator closes it. "
        "It then restates the same work from the reviewer desk and from the accounts desk. "
        "The path is high level: it names who acts, what must already be true, and where the request can leave the main line."
    ))
    story.append(table(
        ["Desk", "Who", "Main job on a request"],
        [
            ["Department", "Creator, usually the HOD", "Save the request, file documents, add stages, submit, raise payment requests, set job status, close."],
            ["Reviewer", "Assigned officer, reviewer, approver, finance or MD when their level is pending", "Decide the request, and review documents and stages they are named on."],
            ["Accounts", "Finance officers", "Schedule or return payment requests, mark Paying, record disbursement, report payments."],
            ["Oversight", "MD and site admin", "Flag or unflag, approve Edit Requests, see inactive vendors, see the full timeline."],
        ],
        [32 * mm, 52 * mm, 86 * mm],
    ))
    story.append(Spacer(1, 4 * mm))
    story.append(P(
        "A flag freezes approval, stage decisions and new stages. Uploads can still go onto a flagged stage. "
        "A closed request cannot be reopened. Recurrent payment schedules can still be added after close."
    ))

    story.append(P("The Three Flows on One Line", "h2"))
    story.append(table(
        ["#", "Request", "Reviewer", "Accounts"],
        [
            ["1", "Save the request and file initiating documents.", "Accept or reject those documents, then approve stage 1.", "Watch. No payment work yet."],
            ["2", "Submit for approval.", "Decide the pending approval level: approve, return or reject.", "If the amount needs a finance level, decide that level."],
            ["3", "Add later stages, file evidence, raise payment requests.", "Review each assigned stage in order.", "Open payment requests appear once review has started."],
            ["4", "Set job status and execution dates.", "Keep reviewing stages as work proceeds.", "Schedule, pay and record disbursement."],
            ["5", "Close as Completed, Paused or Abandoned.", "No further stage work after close.", "May still add a later schedule on a recurrent series."],
        ],
        [10 * mm, 54 * mm, 53 * mm, 53 * mm],
    ))
    story.append(PageBreak())

    # PART 1
    story.append(P("1.  Request Flow, From Save to Close", "h1"))
    story.append(P(
        "The creator owns the request. Only the creator and the site admin manage it. "
        "The creator cannot approve their own request. After the first review action, the request shows as Processing, "
        "and the creator can set a job status while the work is underway."
    ))

    story.append(step(
        "1", "Save the Request", "Creator",
        "Open Projects, start a request, enter the title, items, cost and project, then save. "
        "The request is Saved. It is not yet in approval. Stage 1, Request Initiating Documents, is already on the flow.",
    ))
    story.append(step(
        "2", "File Initiating Documents and Name the Stage Officer", "Creator files. Assigned officer reviews.",
        "Upload the documents that start the request. Name the officer who will review stage 1. "
        "That officer accepts or rejects each file, then approves or disapproves the stage. "
        "A rejected file stays on the stage; a replacement can be uploaded. Stage 1 must be approved before the request itself can be approved.",
        PALE_TEAL,
        continued=True,
    ))
    story.append(step(
        "3", "Submit for Approval", "Creator",
        "Submit once stage 1 is approved. The request moves to In approval. "
        "The chain depends on the request amount under the current policy.",
        continued=True,
    ))
    story.append(Spacer(1, 1 * mm))
    story.append(table(
        ["Request amount", "Approval chain"],
        [
            ["Up to NGN 500,000", "Reviewer, then Approver"],
            ["Up to NGN 5,000,000", "Reviewer, then Approver, then Finance"],
            ["Above NGN 5,000,000", "Reviewer, then Approver, then Finance, then MD"],
        ],
        [55 * mm, 115 * mm],
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(step(
        "4", "Approval Decision", "Officer on the pending level",
        "Each level is decided by a different officer. Approve moves the request to the next level. "
        "When the last level approves, the request is Approved. Return sends it back to the creator to edit and resubmit. "
        "Reject stops the request.",
        PALE_TEAL,
        continued=True,
    ))
    story.append(branch_box("If the Request Leaves the Main Line at Approval", [
        "<b>Returned.</b> The creator edits the request and submits again. The approval chain starts over.",
        "<b>Rejected.</b> The request stops. It is not closed as Completed, Paused or Abandoned; it is rejected.",
        "<b>Flagged.</b> Approval and stage work freeze until the MD or the site admin unflags.",
    ], PALE_RED))
    story.append(step(
        "5", "Run the Document Stages While Work Proceeds", "Creator adds stages and files. Assigned officer decides each stage.",
        "The creator can add later stages, name an officer on each, and upload evidence. "
        "A later stage stays locked until the stage before it is approved. "
        "The assigned officer accepts or rejects every file on the stage, then approves or disapproves the stage. "
        "If a quotation is on a stage, approving that stage can fill the approved cost.",
        continued=True,
    ))
    story.append(step(
        "6", "Raise a Payment Request", "Creator",
        "On the request, make a payment request: part or full, amount, reason, expected date, and an active vendor. "
        "Choosing the vendor shows bank details, special review notes and earlier reviews. "
        "The payment request sits as Pending on Accounts → Payment Requests → Open.",
        PALE_GOLD,
        continued=True,
    ))
    story.append(step(
        "7", "Accounts Schedules and Pays", "Accounts",
        "Accounts schedules the pending payment request, or returns it with a reason. "
        "A scheduled payment appears on Scheduled Payments. Accounts marks it Paying, then records the disbursement with the date, amount and receipt. "
        "The payment request becomes Processing, then Disbursed when the authorised amount is fully recorded.",
        PALE_GOLD,
        continued=True,
    ))
    story.append(step(
        "8", "Track the Job and the Execution Dates", "Creator sets job status. Creator, accounts or site admin set dates.",
        "While the request is open, the creator sets job status: unpaid, partly paid or paid, and in progress or done. "
        "After a payment, the request stays partly paid, or moves to paid when the approved cost is covered. "
        "Three execution dates are recorded, each with the stage that approved the related evidence: start, end, and closed date for execution.",
        continued=True,
    ))
    story.append(step(
        "9", "Close the Request", "Creator",
        "The creator opens Close request and answers whether all payment has been made and whether the work is fully executed and confirmed. "
        "They confirm that a closed request cannot be reopened, choose Completed, Paused or Abandoned, and may add notes. "
        "Completed and Paused need the three execution dates. Abandoned can fill the closed date automatically.",
        PALE_RED,
        continued=True,
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(table(
        ["Close outcome", "Meaning"],
        [
            ["Completed", "The work is finished and the creator is closing it as complete."],
            ["Paused", "The request is closed for now. It still cannot be reopened."],
            ["Abandoned", "The work will not continue. The closed date can be filled on close."],
        ],
        [40 * mm, 130 * mm],
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(P(
        "After close, the request is locked. History stays on the request. "
        "Accounts can still add another schedule on a recurrent series. The MD and the site admin still see the full timeline, including payments added after close."
    ))
    story.append(PageBreak())

    # PART 2
    story.append(P("2.  Reviewer Flow", "h1"))
    story.append(P(
        "A reviewer works from Desk. Items waiting for that officer appear under Pending. "
        "The same officer may review a request approval, a document stage, or both, but only when that decision sits with them. "
        "The person who raised the request cannot decide it."
    ))

    story.append(P("Where Work Arrives", "h2"))
    story.append(table(
        ["Arrival", "What the reviewer sees", "What they do"],
        [
            ["Request submitted", "Desk pending: request to review", "Open the request. Approve, return or reject the pending level."],
            ["Named on a document stage", "Desk pending: stage waiting", "Accept or reject each file, then approve or disapprove the stage."],
            ["Returned request resubmitted", "The chain starts again at the first level", "Decide again. An officer who already decided an earlier level cannot take a later one."],
            ["Comment or flag request", "Comments, or a request to the MD and site admin", "Read and comment. Ask for a flag if assigned. Only the MD and site admin flag or unflag."],
        ],
        [42 * mm, 58 * mm, 70 * mm],
    ))

    story.append(P("Request Approval", "h2"))
    story.append(step(
        "1", "Open the Pending Request", "Reviewer, or the officer named on that level",
        "Confirm the request is In approval and that this level is the one waiting. "
        "Stage 1 documents must already be approved. If they are not, approval stays blocked.",
        PALE_TEAL,
    ))
    story.append(step(
        "2", "Read the Request and the Initiating Documents", "Same officer",
        "Check the title, items, cost, project, history and stage 1 files. "
        "The creator may already have added later stages; those do not replace the approval decision.",
        PALE_TEAL,
        continued=True,
    ))
    story.append(step(
        "3", "Decide", "Same officer",
        "Approve to send the request to the next level, or to mark it Approved if this is the last level. "
        "Return or reject only with a comment of at least a few words, so the creator knows what happened.",
        PALE_TEAL,
        continued=True,
    ))
    story.append(branch_box("Approval Outcomes", [
        "<b>Approve, more levels remain.</b> The next officer is notified. The request stays In approval.",
        "<b>Approve, last level.</b> The request is Approved. Sourcing and later stages can continue.",
        "<b>Return.</b> The request goes back to the creator. After edit and resubmit, review starts again.",
        "<b>Reject.</b> The request stops.",
    ], PALE_TEAL))

    story.append(P("Document and Stage Review", "h2"))
    story.append(P(
        "Stage review is separate from request approval. The creator names the officer on the stage. "
        "If no officer is named, any officer with document-review privilege can decide it. "
        "Stages run in order: a later stage waits until the previous stage is approved."
    ))
    story.append(step(
        "1", "Wait Until the Stage Is Open", "Assigned officer",
        "If the previous stage is not yet approved, the stage shows as locked and waiting.",
        PALE_TEAL,
    ))
    story.append(step(
        "2", "Decide Every Document", "Assigned officer",
        "Accept a file, or reject it with a reason. Every file on the stage must be accepted or rejected before the stage itself can be decided. "
        "A rejected file cannot later be accepted; the creator uploads a replacement.",
        PALE_TEAL,
        continued=True,
    ))
    story.append(step(
        "3", "Approve or Disapprove the Stage", "Assigned officer",
        "Approve the stage when the evidence is enough. Disapprove with a reason when it is not. "
        "An approved stage cannot later be disapproved. Approving a stage that carries a quotation can fill the approved cost on the request.",
        PALE_TEAL,
        continued=True,
    ))
    story.append(step(
        "4", "Leave the Next Stage to the Next Officer", "Assigned officer, then the next named officer",
        "Once this stage is approved, the next stage unlocks. The reviewer does not close the request and does not pay it.",
        PALE_TEAL,
        continued=True,
    ))

    story.append(P("What a Reviewer Does Not Do", "h2"))
    story.append(table(
        ["Action", "Who does it"],
        [
            ["Save, edit or submit the request", "Creator, or site admin"],
            ["Raise a payment request", "Creator, or site admin"],
            ["Schedule, return or pay a payment request", "Accounts"],
            ["Set job status or close the request", "Creator"],
            ["Flag or unflag, or approve an Edit Request", "MD or site admin"],
        ],
        [85 * mm, 85 * mm],
    ))
    story.append(PageBreak())

    # PART 3
    story.append(P("3.  Accounts Flow", "h1"))
    story.append(P(
        "Accounts works from the Account menu: Payment Requests, Requests, Scheduled Payments, Disbursements and Reports. "
        "Payment requests appear after review activity has started on the requisition. "
        "Accounts does not raise the requisition and does not close it. Accounts schedules, pays, records and reports."
    ))

    story.append(P("Account Menu", "h2"))
    story.append(table(
        ["Menu", "What it holds"],
        [
            ["Payment Requests · Open", "Pending payment requests waiting to be scheduled or returned."],
            ["Payment Requests · Accepted", "Payment requests already scheduled, processing or disbursed. Another schedule can be added from here."],
            ["Payment Requests · Returned", "Payment requests sent back to the creator. The creator can archive or resend them."],
            ["Requests · Open / Returned", "Requisitions whose payment work is open, or whose payment request accounts returned as a whole."],
            ["Scheduled Payments", "Authorised payments waiting to be marked Paying."],
            ["Disbursements", "Paying items and recorded bank confirmations with receipts."],
            ["Reports", "Payment reports only, filtered by start date and closed date, exportable as PDF or XLSX."],
            ["Vendors", "Active vendors, bank details and reviews. Inactive vendors stay hidden from accounts."],
        ],
        [52 * mm, 118 * mm],
    ))

    story.append(P("Payment Path", "h2"))
    story.append(step(
        "1", "Open the Pending Payment Request", "Accounts",
        "From Payment Requests → Open, open the requisition. Read the amount, part or full, reason, expected date, vendor, bank details and any invoice-stage note.",
        PALE_GOLD,
    ))
    story.append(step(
        "2", "Schedule or Return", "Accounts",
        "Schedule as a one-off date, or as a recurrent series. Scheduling creates the linked payment on Scheduled Payments and moves the payment request to Accepted. "
        "Return needs a reason. The payment request then sits on Returned until the creator archives or resends it.",
        PALE_GOLD,
        continued=True,
    ))
    story.append(branch_box("Return Paths", [
        "<b>Return one payment request.</b> That PRQ moves to Returned. The creator can resend it, and it becomes Pending again.",
        "<b>Return the requisition payment work.</b> The request moves to Requests → Returned. Accounts can reopen it later.",
        "<b>Flagged request.</b> Schedule, return, pay and reopen stay blocked until the request is unflagged.",
    ], PALE_GOLD))
    story.append(step(
        "3", "Mark Paying", "Accounts",
        "On Scheduled Payments, select the payments to disburse and mark them Paying. "
        "The linked payment request moves to Processing. Paying does not itself record that money has left the bank.",
        PALE_GOLD,
        continued=True,
    ))
    story.append(step(
        "4", "Record the Disbursement", "Accounts",
        "Open the Paying item. Enter the date, the amount paid and the success receipt. "
        "A part recording leaves a balance. When the authorised amount is fully recorded, the payment is confirmed and the payment request is Disbursed.",
        PALE_GOLD,
        continued=True,
    ))
    story.append(step(
        "5", "Notify, Report, and Keep Recurrent Work Moving", "Accounts",
        "A payment notice can be sent to the vendor email, with the receipt. "
        "Accounts reports cover payments only. On an Accepted recurrent series, accounts can add another schedule, or stop the series before the current date. "
        "After the creator closes the request, a later recurrent schedule can still be added.",
        PALE_GOLD,
        continued=True,
    ))

    story.append(P("Accounts and the Request Close", "h2"))
    story.append(P(
        "Accounts can set the three execution dates. Accounts can also mark a request Paid and completed. "
        "The creator still closes the request. Completing or pausing needs the start date, end date and closed date for execution. "
        "Accounts reports use those start and closed dates when filtering."
    ))
    story.append(table(
        ["Accounts can", "Accounts cannot"],
        [
            ["See active vendors, bank details and reviews", "See inactive vendors, or add and edit vendors"],
            ["Schedule, return, pay and record disbursement", "Raise the original payment request, except by adding another schedule"],
            ["Return or reopen payment work on a request", "Close or reopen the request itself"],
            ["Export payment reports", "Change request approval decisions, unless sitting on a finance approval level"],
        ],
        [85 * mm, 85 * mm],
    ))
    story.append(PageBreak())

    # Combined picture
    story.append(P("4.  How the Three Flows Meet", "h1"))
    story.append(P(
        "The request cannot skip review. Payment cannot skip accounts. Close stays with the creator. "
        "The table below is the handover at each gate."
    ))
    story.append(table(
        ["Gate", "Must already be true", "Who opens the gate", "What happens next"],
        [
            ["Submit", "Stage 1 approved", "Creator", "Request enters approval."],
            ["Approve request", "Pending level, stage 1 approved, officer is not the creator", "Reviewer / named level", "Next level, or Approved."],
            ["Approve a later stage", "Previous stage approved; every file decided", "Assigned officer", "Next stage unlocks. Approved cost may fill."],
            ["Payment request", "Request not closed or flagged; vendor is active", "Creator", "Pending item on Accounts Open."],
            ["Schedule", "Payment request is Pending", "Accounts", "Payment appears on Scheduled Payments."],
            ["Paying", "Payment is scheduled", "Accounts", "Payment request Processing."],
            ["Disburse", "Payment is Paying; receipt on file", "Accounts", "Part paid, or Disbursed."],
            ["Close", "Creator; dates filled unless abandoning; no-reopen confirmed", "Creator", "Completed, Paused or Abandoned. Request locked."],
        ],
        [32 * mm, 52 * mm, 38 * mm, 48 * mm],
    ))

    story.append(P("Status Names Used on the Request", "h2"))
    story.append(table(
        ["Status", "When it appears"],
        [
            ["Saved", "Created and not yet submitted."],
            ["In approval", "Submitted and waiting on a level."],
            ["Returned", "Sent back for correction."],
            ["Rejected", "Stopped at approval."],
            ["Approved", "Last approval level has approved."],
            ["Processing", "Review activity has started."],
            ["Unpaid / partly paid / paid, in progress or done", "Creator job status, updated as payments land."],
            ["Paid and completed", "Accounts has marked the request paid and completed."],
            ["Flagged", "MD or site admin has frozen the request, a stage or a file."],
            ["Completed / Paused / Abandoned", "Creator has closed the request."],
        ],
        [70 * mm, 100 * mm],
    ))

    story.append(P("Payment-Request Status Names", "h2"))
    story.append(table(
        ["Status", "Where it sits", "Who moves it"],
        [
            ["Pending", "Payment Requests · Open", "Creator raises it. Accounts schedules or returns it."],
            ["Returned", "Payment Requests · Returned", "Accounts returns it. Creator archives or resends."],
            ["Scheduled", "Accepted, and Scheduled Payments", "Accounts schedules it."],
            ["Processing", "Accepted, and Paying", "Accounts marks Paying, or records a part disbursement."],
            ["Disbursed", "Accepted, and Disbursements", "Accounts records the full authorised amount."],
        ],
        [32 * mm, 62 * mm, 76 * mm],
    ))

    story.append(Spacer(1, 4 * mm))
    story.append(P(
        "This is the high-level operating path. Desk labels, privilege toggles and a named stage officer can change who sees a button, "
        "but they do not change the order: save, review documents, approve the request, run stages, request payment, schedule and pay, then close."
    ))
    return story


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(OUT),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=18 * mm,
        bottomMargin=16 * mm,
        title="Hydroferric Requisitions — High-Level Flow",
        author="Hydroferric Requisitions",
    )
    doc.build(build(), onFirstPage=cover_page, onLaterPages=header_footer)
    print(OUT)


if __name__ == "__main__":
    main()
