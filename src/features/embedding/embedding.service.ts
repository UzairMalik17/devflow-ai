import { embeddingApiKeyManager } from "@/lib/gemini/embedding-key-manager";
import type { RepositoryChunk } from "../repositories/repository.chunking";
import {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
} from "./embedding.config";

type BatchEmbeddingResponse = {
  embeddings?: Array<{
    values?: number[];
  }>;
};

export async function generateDocumentEmbeddings(
  chunks: RepositoryChunk[],
): Promise<number[][]> {
  if (chunks.length === 0) {
    return [];
  }

  if (chunks.length > EMBEDDING_BATCH_SIZE) {
    throw new Error(
      `Embedding batch cannot contain more than ${EMBEDDING_BATCH_SIZE} chunks.`,
    );
  }

  const apiKey = embeddingApiKeyManager.getNextAvailableApiKey()?.apiKey;

  if (!apiKey) {
    throw new Error("No available Gemini embedding API key.");
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:batchEmbedContents`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        requests: chunks.map((chunk) => ({
          model: `models/${EMBEDDING_MODEL}`,
          content: {
            parts: [
              {
                text: `title: ${chunk.path} | text: ${chunk.content}`,
              },
            ],
          },
          embedContentConfig: {
            outputDimensionality: EMBEDDING_DIMENSIONS,
          },
        })),
      }),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Gemini embedding request failed with status ${response.status}.`,
    );
  }

  const data = (await response.json()) as BatchEmbeddingResponse;

  const embeddings = data.embeddings?.map((embedding) => embedding.values);

  if (
    !embeddings ||
    embeddings.length !== chunks.length ||
    embeddings.some((embedding) => !embedding)
  ) {
    throw new Error("Gemini returned an invalid embedding response.");
  }

  return embeddings as number[][];
}

export async function generateQueryEmbedding(
  query: string,
  apiKey: string = process.env.GEMINI_API_KEY!,
): Promise<number[]> {
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        content: {
          parts: [
            {
              text: `task: code retrieval | query: ${query}`,
            },
          ],
        },
        outputDimensionality: EMBEDDING_DIMENSIONS,
      }),
    },
  );

  if (!response.ok) {
    const errorBody = await response.text();

    throw new Error(
      `Gemini query embedding request failed with status ${response.status}: ${errorBody}`,
    );
  }

  const data = (await response.json()) as {
    embedding?: {
      values?: number[];
    };
  };

  const embedding = data.embedding?.values;

  if (!embedding) {
    throw new Error("Gemini returned no query embedding.");
  }

  if (embedding.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Gemini returned an embedding with ${embedding.length} dimensions.`,
    );
  }

  return embedding;
}
