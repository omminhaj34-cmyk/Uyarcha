import { publicJobPage } from "../_shared/jobPages";
import type { PagesContext } from "../_shared/pages";

export const onRequestGet = (context: PagesContext) => publicJobPage(context);
export const onRequestHead = onRequestGet;
