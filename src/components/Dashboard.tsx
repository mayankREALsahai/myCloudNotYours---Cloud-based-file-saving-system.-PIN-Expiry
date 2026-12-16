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

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <Composer onPosted={load} />

        {error && <p className="text-center text-sm text-red-600 dark:text-red-400">{error}</p>}

        <section className="space-y-3">
          {posts === null ? (
            <p className="text-center text-sm text-zinc-500">Loading...</p>
          ) : visible.length === 0 ? (
            <p className="text-center text-sm text-zinc-500">Nothing here yet. Drop something above.</p>
          ) : (
            visible.map((p) => (
              <PostCard
                key={p.id}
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
