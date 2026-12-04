# Community demo data

The optional demo seed creates synthetic registrations for a dedicated demo event.
Use an initialized local Community database and the same local object-storage root
as the API. It does not configure or restart a running preview.

```sh
COMMUNITY_DEMO_SEED=I_UNDERSTAND \
DEPLOYMENT_MODE=community \
DATABASE_URL=postgres://nennbox:nennbox-local@127.0.0.1:5433/nennbox \
COMMUNITY_ORGANIZATION_SLUG=your-local-organization \
STORAGE_LOCAL_ROOT=/absolute/path/to/local-storage \
npm run community:demo-seed
```

The organization must already exist. Optional `COMMUNITY_DEMO_EVENT_SLUG` and
`COMMUNITY_DEMO_EVENT_NAME` select the demo event. Without `STORAGE_LOCAL_ROOT`,
document types are configured but no files are uploaded.

Thomas Berger has a reviewed Fahrerlizenz and a missing Fahrzeugschein. Anja
Richter has two uploaded documents awaiting review. Each PDF contains the document
type, participant, configured event name and an explicit synthetic-data disclaimer;
it is not a valid license or vehicle registration. Open the attachments through
the entry's document controls to exercise review and rejection.

Re-running the seed does not duplicate current documents. It replaces only a
latest document uploaded by `demo-seed` whose SHA-256 exactly matches the old,
broken PDF placeholder. Historical versions and organizer uploads are retained;
a newer real upload always takes precedence over an old placeholder.

PDF tests use Poppler's real `pdftotext` reader (`poppler-utils` on Debian/Ubuntu).
Run `npx vitest run scripts/community-demo-pdf.test.ts`; for the database and
storage round trip, set `NENNBOX_TEST_DATABASE_URL` to an isolated test database
and run `npx vitest run scripts/community-demo-documents.integration.test.ts`.
