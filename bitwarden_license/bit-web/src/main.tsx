import { startWebReact } from "@bitwarden/web-react/start";

import { bitReactShell } from "./app/react-shell";

void startWebReact({ flavor: "bit", bit: bitReactShell });
