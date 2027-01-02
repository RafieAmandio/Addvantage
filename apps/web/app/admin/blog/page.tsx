import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { createPost } from "@/features/blog/admin/actions";
import { listPostsForAdmin } from "@/features/blog/queries";
import { Panel } from "@/components/ui/Panel";

export const metadata: Metadata = { title: "Blog" };
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });

export default async function AdminBlogPage() {
  await requireAdmin();
  const posts = await listPostsForAdmin();
  const live = posts.filter((p) => p.published).length;

  return (
    <Panel
      title="Blog"
      sub={`${live} published · ${posts.length - live} draft`}
      action={
        <form action={createPost}>
          <button type="submit" className="inline-flex h-9 items-center rounded-full bg-brand px-4 text-[13px] font-semibold text-black transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            New post
          </button>
        </form>
      }
    >
      {posts.length === 0 ? (
        <p className="py-10 text-center text-[14px] text-white/55">No posts yet.</p>
      ) : (
        <ul className="-mx-5 divide-y divide-white/[0.07] border-t border-white/[0.07]">
          {posts.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/blog/${p.id}`} className="flex items-center justify-between gap-4 px-5 py-3 transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-white">{p.title || "Untitled"}</span>
                  <span className="mt-0.5 block text-[12px] text-white/55">Edited {day(p.updatedAt)}</span>
                </span>
                <span className={`shrink-0 text-[12px] font-medium ${p.published ? "text-up" : "text-white/55"}`}>{p.published ? "Published" : "Draft"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
