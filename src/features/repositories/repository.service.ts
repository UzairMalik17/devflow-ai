import { eq, desc } from "drizzle-orm";
import { db } from "@/db";
import { repositories } from "@/db/schema/repositories";
import { repositoryChunks } from "@/db/schema/repository-chunks";
import {
  getGitHubRepository,
  GitHubRepositoryError,
  type GitHubRepository,
} from "./github.repository";
import { generateQueryEmbedding } from "../embedding/embedding.service";
import {
  findSimilarRepositoryChunks,
  updateRepository,
} from "./repository.repository";
import { generateRepositoryAnswer } from "../llm/llm.service";
import { chunkingQueue } from "@/lib/queue/chunking-queue";
import type { Repository } from "@/db/schema/repositories";
import { IngestionStatus } from "@/constants/enums";

export class RepositoryLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepositoryLimitError";
  }
}

export class InvalidRepositoryUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRepositoryUrlError";
  }
}
export class RepositoryNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepositoryNotFoundError";
  }
}

export async function analyzeRepository(repositoryUrl: string) {
  try {
    const repositoryReference = parseRepositoryUrl(repositoryUrl);

    const githubRepository = await getGitHubRepository(
      repositoryReference.owner,
      repositoryReference.name,
    );

    const existingRepository = await findRepositoryByFullName(
      githubRepository.fullName,
    );

    const isNewRepo = !existingRepository;
    const hasCommitChanged =
      existingRepository?.latestCommitSha !== githubRepository.latestCommitSha;
    const needsRetry =
      existingRepository?.ingestionStatus === IngestionStatus.FAILED;

    const repository = existingRepository
      ? hasCommitChanged
        ? await updateRepository(existingRepository.id, {
            latestCommitSha: githubRepository.latestCommitSha,
          })
        : existingRepository
      : await saveRepository(githubRepository);

    if (isNewRepo || hasCommitChanged || needsRetry) {
      await chunkingQueue.add("chunk-repository", repository);
    }

    return {
      message: "Repository ingested successfully.",
      repository: {
        owner: repository.owner,
        name: repository.name,
        id: repository.id,
      },
    };
  } catch (error) {
    if (error instanceof GitHubRepositoryError) {
      if (error.status === 404) {
        throw new RepositoryNotFoundError(
          "Repository not found or inaccessible.",
        );
      }

      throw new Error("Unable to access the repository.");
    }

    if (
      error instanceof InvalidRepositoryUrlError ||
      error instanceof RepositoryLimitError
    ) {
      throw error;
    }

    console.error("Failed to process repository:", error);

    throw new Error("Unable to process repository.");
  }
}

export async function findRepositoryByFullName(fullName: string) {
  const [repository] = await db
    .select()
    .from(repositories)
    .where(eq(repositories.fullName, fullName))
    .limit(1);

  return repository ?? null;
}

export async function findRepositoryById(repositoryId: string) {
  const [repository] = await db
    .select()
    .from(repositories)
    .where(eq(repositories.id, repositoryId))
    .limit(1);

  return repository ?? null;
}

export async function findRepositoryChunks(repositoryId: string) {
  const chunks = await db
    .select()
    .from(repositoryChunks)
    .where(eq(repositoryChunks.repositoryId, repositoryId));

  return chunks;
}

export async function saveRepository(repository: GitHubRepository) {
  const [createdRepository] = await db
    .insert(repositories)
    .values(repository)
    .returning();

  return createdRepository;
}

function parseRepositoryUrl(repositoryUrl: string) {
  const url = new URL(repositoryUrl);

  if (url.hostname !== "github.com") {
    throw new InvalidRepositoryUrlError("Repository must be hosted on GitHub.");
  }

  const pathname = url.pathname.replace(/\/$/, "");

  if (pathname.includes("//")) {
    throw new InvalidRepositoryUrlError("Invalid GitHub repository URL.");
  }

  const segments = pathname.split("/").filter(Boolean);

  if (segments.length < 2) {
    throw new InvalidRepositoryUrlError("Invalid GitHub repository URL.");
  }

  const [owner, rawName] = segments;

  const name = rawName.endsWith(".git") ? rawName.slice(0, -4) : rawName;

  if (!owner || !name) {
    throw new InvalidRepositoryUrlError("Invalid GitHub repository URL.");
  }

  return {
    owner,
    name,
  };
}

export async function chatWithRepository(
  repository: Repository,
  query: string,
) {
  const embedding = await generateQueryEmbedding(query);

  const chunks = await findSimilarRepositoryChunks(repository.id, embedding, 5);

  const repositoryAnswer = await generateRepositoryAnswer(query, chunks);

  return {
    repository: {
      id: repository.id,
      fullName: repository.fullName,
    },
    query,
    answer: repositoryAnswer.answer,
    sources: repositoryAnswer.sources,
  };
}

export async function allRepositories() {
  return await db
    .select()
    .from(repositories)
    .orderBy(desc(repositories.createdAt));
}
