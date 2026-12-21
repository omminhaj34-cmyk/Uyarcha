import type { AuthorProfile } from "../lib/siteConfig";

export const PUBLIC_POST_STATUSES = ["published", "scheduled"] as const;

export interface Article{

id:string

title:string

slug:string

content:string

excerpt:string

category:string

publish_date:string|Date

image:string

views:number

status:'draft'|'published'|'scheduled'

featured:boolean

seo_description?:string

created_at:string|Date

updated_at?:string|Date

author?:string

author_id?:string|null

author_profile?:AuthorProfile|null

readTime?:string

date?:string

seo_title?:string

seo_keywords?:string

tags?:string[]

canonicalSlug?:string

deleted?:boolean

}
