import { jobSitemap } from "./_shared/jobPages";
import type { PagesContext } from "./_shared/pages";

export const onRequestGet = (context: PagesContext) => jobSitemap(context);
export const onRequestHead = onRequestGet;
