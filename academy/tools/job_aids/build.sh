#!/usr/bin/env bash
# Rebuild the IHB-100 job aids into downloads/ihb-100/. Run from academy/.
# Needs: node with the "docx" package, python3 with openpyxl, LibreOffice (soffice).
set -euo pipefail
OUT=downloads/ihb-100; WORK=$(mktemp -d)
node tools/job_aids/docs.js "$WORK"
python3 tools/job_aids/sheets.py "$WORK"
cd "$WORK"
for f in *.docx; do zip -d "$f" '*/' >/dev/null 2>&1 || true; done
PDFS="accessible-hiring-audit partner-directory cpa-handoff-sheet task-card-set job-ad-checklist pre-offer-questions-card interactive-process-checklist check-in-forms supervisor-pocket-guide"
for n in $PDFS; do
  soffice --headless --convert-to 'pdf:writer_pdf_Export:{"UseTaggedPDF":{"type":"boolean","value":"true"},"PDFUACompliance":{"type":"boolean","value":"true"}}' "$n.docx" >/dev/null
done
cd - >/dev/null
mkdir -p "$OUT"
cp "$WORK"/*.xlsx "$OUT"/
for n in $PDFS; do cp "$WORK/$n.pdf" "$OUT"/; done
for n in partner-outreach-email-template job-description-template interview-guide procedure-template job-coach-agreement; do cp "$WORK/$n.docx" "$OUT"/; done
echo "Job aids written to $OUT. Open each workbook in Excel once, or run the xlsx skill's recalc.py, so formulas show values in previews."
