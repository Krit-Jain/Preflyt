import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { format, getFileInfo, resolveConfig } from "prettier";

/**
 * Writes a generated file formatted with the repo's Prettier settings, so a
 * study's output passes `pnpm format:check` without a second command. Files
 * Prettier ignores (recorded fixtures) are written exactly as given.
 */
export async function writeFormatted(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const { ignored } = await getFileInfo(path, { ignorePath: ".prettierignore" });
  if (ignored) {
    await writeFile(path, `${content}\n`);
    return;
  }
  const options = (await resolveConfig(path)) ?? {};
  await writeFile(path, await format(content, { ...options, filepath: path }));
}
