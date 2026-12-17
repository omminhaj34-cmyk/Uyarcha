import { publicArticlePage } from "../_shared/articlePages";
import type { PagesContext } from "../_shared/pages";

export const onRequest = (context: PagesContext) =>
  publicArticlePage(context);