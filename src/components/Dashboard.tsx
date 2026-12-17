"use client";

import { useCallback, useEffect, useState } from "react";
import Composer from "./Composer";
import Header from "./Header";
import PostCard from "./PostCard";
import { api } from "@/lib/client";
import type { Post } from "@/lib/types";

const POLL_MS = 4000;

type Unlocked = Record<string, { token: string; post: Post }>;

export default function Dashboard() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [unlocked, setUnlocked] = useState<Unlocked>({});
  const [error, setError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ posts: Post[] }>("/api/posts");
      setPosts(data.posts);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load posts");
    }
  }, []);

  // Refresh every few seconds, and when the window regains focus.
  // Polling keeps locked content off any public channel.
  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, POLL_MS);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const onUnlock = useCallback((post: Post, token: string) => {
    if (!post.locked) return;
    setUnlocked((u) => ({ ...u, [post.id]: { token, post } }));
  }, []);

  const onAuthLost = useCallback((id: string) => {
    setUnlocked((u) => {
      const next = { ...u };
      delete next[id];
      return next;
    });
  }, []);

  const visible = (posts ?? []).map((p) => (unlocked[p.id] ? { ...p, ...unlocked[p.id].post } : p));

  return (
    <div className="min-h-screen">
      <Header />

      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold tracking-wider text-white shadow-md transition hover:scale-105 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {composerOpen ? "CLOSE" : "POST"}
          </button>
        </div>

        {composerOpen && (
          <Composer
            onPosted={() => {
              setComposerOpen(false);
              load();
            }}
          />
        )}

        {error && <p className="text-center text-sm text-red-600 dark:text-red-400">{error}</p>}

        <section className="space-y-4">
          {posts === null ? (
            <p className="text-center text-sm text-zinc-500">Loading...</p>
          ) : visible.length === 0 ? (
            <p className="text-center text-sm text-zinc-500">Nothing here yet. Tap POST above to drop something.</p>
          ) : (
            visible.map((p, index) => (
              <PostCard
                key={p.id}
                index={index}
                post={p}
                token={unlocked[p.id]?.token}
                onUnlock={onUnlock}
                onAuthLost={() => onAuthLost(p.id)}
                onChanged={load}
              />
            ))
          )}
        </section>
      </main>
    </div>
  );
}
