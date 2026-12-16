import ThemeToggle from "./ThemeToggle";

export default function Header() {
  const repo = process.env.NEXT_PUBLIC_REPO_URL;
  return (
    <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/80 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/80">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight">myCloudnotyours</h1>
          <p className="text-xs text-zinc-500">Made by Mayank</p>
        </div>
        <div className="flex items-center gap-2">
          {repo && (
            <a
              href={repo}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Repo ↗
            </a>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
