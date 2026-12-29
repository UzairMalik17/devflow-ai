import { Worker } from "bullmq";
import { redisConnection } from "../lib/queue/redis";
import { storeRepositoryChunks } from "@/features/repositories/repository.repository";
import { downloadGitHubRepositoryArchive } from "@/features/repositories/github.repository";
import { eachArchiveFile } from "@/features/repositories/repository.archive";
import {
  chunkRepositoryFile,
  type RepositoryChunk,
} from "@/features/repositories/repository.chunking";
import { embeddingQueue } from "@/lib/queue/embedding-queue";
import { IngestionStatus } from "@/constants/enums";
import {
  updateRepository,
  deleteRepositoryChunks,
} from "@/features/repositories/repository.repository";
import { CHUNK_BATCH_SIZE } from "@/features/repositories/repository.config";

const worker = new Worker(
  "repository-chunking",
  async (job) => {
    console.log(`Chunking job ${job.id} started`);
    await updateRepository(job.data.id, {
      ingestionStatus: IngestionStatus.PROCESSING,
    });

    try {
      await deleteRepositoryChunks(job.data.id);

      const archive = await downloadGitHubRepositoryArchive(
        job.data.owner,
        job.data.name,
        job.data.defaultBranch,
      );

      const pendingChunks: RepositoryChunk[] = [];
      let totalChunks = 0;

      const flushChunks = async () => {
        if (pendingChunks.length === 0) return;

        await storeRepositoryChunks(job.data.id, pendingChunks);
        totalChunks += pendingChunks.length;
        pendingChunks.length = 0;
      };

      const { processedFiles } = await eachArchiveFile(
        archive,
        async (file) => {
          const fileChunks = chunkRepositoryFile(file);

          for (const chunk of fileChunks) {
            pendingChunks.push(chunk);

            if (pendingChunks.length >= CHUNK_BATCH_SIZE) {
              await flushChunks();
            }
          }
        },
      );

      await flushChunks();

      console.info("Repository chunking complete", {
        jobId: job.id,
        repositoryId: job.data.id,
        processedFiles,
        totalChunks,
      });

      if (totalChunks > 0) {
        await embeddingQueue.add("embed-repository", {
          repositoryId: job.data.id,
        });
      } else {
        console.warn("Skipping embedding job because no chunks were produced", {
          jobId: job.id,
          repositoryId: job.data.id,
          processedFiles,
        });
      }

      return {
        message: "Chunking test completed",
        repositoryId: job.data.id,
        processedFiles,
        totalChunks,
      };
    } catch (error) {
      try {
        await updateRepository(job.data.id, {
          ingestionStatus: IngestionStatus.FAILED,
        });
      } catch (statusError) {
        console.error("Failed to mark repository as FAILED", {
          jobId: job.id,
          repositoryId: job.data.id,
          statusError,
        });
      }
      throw error;
    }
  },
  {
    connection: redisConnection,
    concurrency: 1,
  },
);

worker.on("completed", (job) => {
  console.log(`Chunking job ${job.id} completed:`, job.returnvalue);
});

worker.on("failed", (job, error) => {
  console.error(`Chunking job ${job?.id} failed:`, error.message);
});

worker.on("error", (error) => {
  console.error("Chunking worker error:", error.message);
});

console.log("Chunking worker is waiting for jobs...");

async function shutdown(signal: string) {
  console.log(`${signal} received. Closing Chunking worker...`);

  await worker.close();
  await redisConnection.quit();

  console.log("Chunking worker shut down cleanly.");
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
