# PDF artifacts

`createPrintDocumentsPdf` is exported from `@nennbox/artifacts/pdf`.

- Waivers produce one A4 page per driver and named codriver. Age is calculated on the event's literal ISO calendar date; the 18th birthday does not require a guardian signature. Missing birth dates remain blank/unknown.
- Organizer waiver text is never rewritten or truncated. Full legacy contracts use a compact three-column layout down to the existing paper renderer's 5.9 pt fallback. Normal-length contracts retain 9.5 pt type. Oversized content fails explicitly instead of dropping legal wording.
- Stamp cards are 85 × 55 mm, ten per A4 sheet, one card per entry. Cut along the 0.5 pt borders. Station keys `paperwork`, `technical`, and `transponder` (and legacy PA/TA/TR inputs) print as Papierabnahme, Technische Abnahme, and Transponder. Custom station names are preserved and wrapped within the stamp box; names exceeding three lines fail explicitly.
- All QR payloads are exclusively the supplied HTTP(S) admin entry URL, with medium error correction and a four-module quiet zone. PDFs are for internal processing, not public posting.
- Event dates use German long dates and birth dates use DD.MM.YYYY without shifting calendar days. Generation timestamps use `eventTimezone` (IANA; legacy default Europe/Berlin), including the local timezone abbreviation.
- Unicode DejaVu fonts, monochrome rules, generation timestamps, and NENNBOX source labels are embedded in every output.

Run `npm run test --workspace @nennbox/artifacts`. Text extraction tests require Poppler's `pdftotext` executable (`poppler-utils` on Debian/Ubuntu). They inspect actual PDF font mappings and content, not renderer mocks.

Generate examples with `npm run build --workspace @nennbox/artifacts && node packages/artifacts/examples/generate-print.mjs`. PDFs are written to the ignored `examples/print/` directory.
