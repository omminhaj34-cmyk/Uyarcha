# Supabase setup

The [Notes CMS setup guide](docs/notes-cms-setup.md) covers the migration order, preview database, required Auth settings, Edge Function secrets, and the first Super Admin. The [schema guide](docs/notes-cms-schema.md) describes the academic hierarchy, content relations, private buckets, and role enforcement.

For the hosted `profiles.cms_role` error, use the [production admin authentication repair](docs/admin-authentication-repair.md).

The [CMS and global search production repair](docs/cms-production-repair.md) records the completed database release and the commands for Edge Functions and Cloudflare Pages.

An existing administrator with `profiles.role = 'admin'` can sign in as Super Admin after completing MFA. Assign Editor and Contributor roles through **User management**. For a new project, create or invite the first Auth account in the Supabase dashboard and use the bootstrap SQL in the setup guide.
