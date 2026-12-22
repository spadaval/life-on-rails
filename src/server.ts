// TanStack Start server entry. The build turns this into dist/server/server.js,
// which exports a fetch handler and opens no socket; scripts/serve.mjs does that.
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { boot } from "./server/boot.js";
import { clockForRequest } from "./server/clock.js";
import { demoVariantForRequest } from "./server/demo.js";
import { sql } from "./db/client.js";
import { freshVault } from "./server/memory/vault.js";

boot();

export default createServerEntry({
  // On the test database alone, a request can fix the clock (`at=`) and pick a demo variant (`data=`).
  fetch(request) {
    return clockForRequest(request, async () => {
      await demoVariantForRequest(request);
      // A note saved in another editor shows in this very answer.
      await freshVault(sql);
      return handler.fetch(request);
    });
  },
});
