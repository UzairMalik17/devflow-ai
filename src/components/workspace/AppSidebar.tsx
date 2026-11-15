"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRepositoryRefresh } from "@/context/repository-refresh-context";
import { IngestionStatus } from "@/constants/enums";
import Image from "next/image";

export type Repository = {
  id: string;
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string;
  htmlUrl: string;
  ingestionStatus: IngestionStatus;
  createdAt: string;
  updatedAt: string;
};

export const ingestionStatusStyles: Record<
  IngestionStatus,
  { label: string; className: string }
> = {
  [IngestionStatus.PENDING]: {
    label: "Pending",
    className: "bg-yellow-500/10 text-yellow-400",
  },
  [IngestionStatus.PROCESSING]: {
    label: "Processing",
    className: "bg-blue-500/10 text-blue-400",
  },
  [IngestionStatus.COMPLETED]: {
    label: "Completed",
    className: "bg-green-500/10 text-green-400",
  },
  [IngestionStatus.FAILED]: {
    label: "Failed",
    className: "bg-red-500/10 text-red-400",
  },
};

export function AppSidebar() {
  const router = useRouter();
  const pathname = usePathname();

  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { repositoryRefreshKey } = useRepositoryRefresh();

  useEffect(() => {
    async function fetchRepositories() {
      try {
        setError(null);

        const response = await fetch("/api/repositories");

        if (!response.ok) {
          throw new Error("Failed to fetch repositories.");
        }

        const data: { repositories: Repository[] } = await response.json();

        setRepositories(data.repositories);
      } catch {
        setError("Could not load repositories.");
      } finally {
        setIsLoading(false);
      }
    }

    fetchRepositories();
  }, [repositoryRefreshKey]);

  return (
    <aside className="sticky top-0 hidden h-[100vh] w-64 shrink-0 flex-col overflow-y-auto border-r border-white/10 bg-[#171717] p-4 md:flex">
      <Link href="/" className="mb-8 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f2f0eb]">
          <Image src="/icon.svg" alt="" width={27} height={27} priority />
        </span>

        <span className="text-lg font-semibold tracking-tight">DevFlow AI</span>
      </Link>

      <Link
        href="/#analyze-repository"
        className="flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2.5 text-sm transition-colors hover:bg-white/5"
      >
        <span aria-hidden="true" className="text-lg">
          +
        </span>
        New analysis
      </Link>

      <div className="mt-8">
        <h2 className="px-2 text-xs font-medium tracking-wider text-[#a3a3a3]">
          REPOSITORIES
        </h2>

        <div className="mt-4 space-y-1">
          {isLoading ? (
            <p className="px-2 text-sm text-[#a3a3a3]">
              Loading repositories...
            </p>
          ) : error ? (
            <p className="px-2 text-sm text-red-400">{error}</p>
          ) : repositories.length === 0 ? (
            <p className="px-2 text-sm leading-6 text-[#a3a3a3]">
              Your analyzed repositories will appear here.
            </p>
          ) : (
            repositories.map((repository) => {
              const isSelected = pathname.startsWith(`/${repository.id}/`);

              const status = ingestionStatusStyles[repository.ingestionStatus];

              return (
                <button
                  key={repository.id}
                  type="button"
                  onClick={() => router.push(`/${repository.id}/chat`)}
                  aria-pressed={isSelected}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:cursor-pointer ${
                    isSelected
                      ? "bg-white/10 text-white"
                      : "text-[#a3a3a3] hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="block truncate font-medium">
                    {repository.name}
                  </span>

                  <span className="mt-1 block truncate text-xs opacity-70">
                    {repository.owner}
                  </span>

                  <span
                    className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}
                  >
                    {status.label}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="mt-auto border-t border-white/10 pt-4">
        <p className="text-sm font-medium">About this project</p>

        <p className="mt-2 text-xs leading-5 text-[#a3a3a3]">
          An evolving AI engineering project. Demo limits apply.
        </p>

        <Link
          href="/docs"
          className="mt-3 inline-flex text-sm text-[#d4d4d4] underline decoration-white/30 underline-offset-4 transition-colors hover:text-white"
        >
          Read documentation
        </Link>
      </div>
    </aside>
  );
}
