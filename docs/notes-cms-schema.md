# Notes CMS schema

## Academic hierarchy

| Table | Relationships and rules |
| --- | --- |
| `universities` | Unique slug and a short display abbreviation |
| `schemes` | Belongs to a university. Slug is unique within the university. |
| `courses` | Belongs to a scheme. Slug is unique within the scheme. |
| `branches` | Belongs to a course. Slug is unique within the course. |
| `semesters` | Belongs to a branch. Semester number is unique within the branch. |
| `subjects` | Belongs to a university. Stores the reusable code, slug, name, and description. |
| `curriculum_subjects` | Assigns a subject to a semester in the same university. The same subject can be reused in multiple branches and schemes. |
| `modules` | Belongs to a subject. Module numbers are unique per subject. |
| `note_categories` | Named resource categories grouped into Notes, PYQ, Important Questions, Revision, Syllabus, and Other. |

`study_catalog` exposes academic labels and identifiers. It includes academic scopes that have yet to receive subjects. The public filters use this catalog and the subject listings use paginated search. Subject search matches the subject code, name, description, and published resource searches. Resource search uses a PostgreSQL full-text index for titles, descriptions, rich text, and tags.

## Notes, publication, and storage

| Table or view | Purpose |
| --- | --- |
| `notes` | UUID, title, slug, description, HTML, tags, author, source, distribution rights, academic year, and exam session. Contains the primary curriculum, subject, optional module, resource category, validated file references and paths, SEO fields, indexing, status, featured/download flags, counters, authoring account, and timestamps. |
| `note_curricula` | Associates a note with its primary curriculum and any additional assignments of the same subject. Composite UUID foreign keys enforce the subject relationship. |
| `public_notes` | Explicit published-only projection for public pages and related materials. The authoring account, storage paths, source permissions, drafts, and scheduled resources stay in the CMS. |
| `study_index` | Canonical paths for eligible published notes and their academic pages. Reflects per-note and site-wide indexing controls. |
| `media_files` | Registered bucket, object path, filename, detected MIME type, byte size, uploader, and pending-removal state. |

A published note must have a registered PDF and distribution rights. A future publication time schedules public visibility. Unpublish, archive, and delete remove the note from the public projection and sitemap immediately. Saves update metadata and curriculum assignments in one transaction and reject stale edit versions.

The `notes-pdfs` and `notes-thumbnails` buckets are private. Study files use `university/scheme/course/branch/semester/subject/uuid.ext`. The media Edge Function verifies the file signature and applies the configured size limit before writing. Public readers obtain 180-second Storage links for eligible published files. Unpublishing stops new links from being issued. A previously issued link can remain valid until it expires. The optional download button controls the site’s download action. A reader can save a file their browser can display. [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

`blog-images`, `certificate-images`, and `company-logos` hold managed public images. The media library can browse the historical `Image` and `images` buckets. Legacy SVG uploads retain the existing route. Managed files are immutable per object path. A replacement uploads a new object and the editor updates the reference. Deletion first claims the unreferenced media row, so an attachment cannot be linked while it is being removed. Pending removals can be retried from the media library.

## Roles and operational records

| Table | Purpose |
| --- | --- |
| `profiles` | Keeps the existing Auth user UUID and legacy role. `cms_role` grants the new role explicitly. Legacy `admin` maps to Super Admin after MFA. |
| `admin_activity_logs` | Records editorial operations with the actor UUID, action, record type, identifier, safe label, and time. |
| `contact_messages` | Validated contact submissions, read/archive status, and email delivery status. Visible to Super Admin only. |
| `site_settings` | Single public configuration record for Notes copy, indexing, the AdSense loader, and the PDF upload cap. Updates require Super Admin. |
| `note_events` | Study and career activity. Public ingestion validates the target, rate-limits activity, and deduplicates in ten-minute windows. Daily keyed hashes replace raw IP addresses. |

Super Admins manage roles, settings, messages, reporting, and content deletion. Editors manage academic data and editorial content and can publish notes. Contributors can edit their own Notes drafts, upload attachments, and submit them for review. Profiles and all private content are protected by grants, Row Level Security, and the JWT MFA assurance level. Supabase service-role credentials stay in server functions. [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)

Dashboard content totals come from PostgreSQL. In-app counters represent recorded actions within the deduplication limits. Traffic totals and revenue come from the official Google APIs when configured.
