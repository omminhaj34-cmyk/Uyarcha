import { homePage } from "./_shared/homePage";
import type { PagesContext } from "./_shared/pages";

export function onRequest(
  context: PagesContext,
): Promise<Response> {
  return homePage(context);
}