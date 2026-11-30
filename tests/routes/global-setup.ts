import {execFileSync} from "node:child_process";

export default function setup() {
  execFileSync("pnpm", ["astro", "build"], {
    env: {
      ...process.env,
      // eslint-disable-next-line @typescript-eslint/naming-convention -- We don't control this variable name
      NODE_ENV: "production",
    },
  });
}
