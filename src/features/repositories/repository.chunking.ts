import { type RepositoryFile } from "./repository.archive";
import { CHUNK_SIZE, CHUNK_OVERLAP } from "./repository.config";

export type RepositoryChunk = {
  id?: string;
  path: string;
  content: string;
};

export function chunkRepositoryFile(file: RepositoryFile): RepositoryChunk[] {
  const chunks: RepositoryChunk[] = [];

  let start = 0;

  while (start < file.content.length) {
    const end = Math.min(start + CHUNK_SIZE, file.content.length);

    chunks.push({
      path: file.path,
      content: file.content.slice(start, end),
    });

    if (end === file.content.length) {
      break;
    }

    start = end - CHUNK_OVERLAP;
  }

  return chunks;
}
