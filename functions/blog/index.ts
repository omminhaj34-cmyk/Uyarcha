import { blogPage } from "../_shared/blogPage";

import type {
  PagesContext,
} from "../_shared/pages";

export function onRequest(
  context: PagesContext,
): Promise<Response> {
  return blogPage(context);
}