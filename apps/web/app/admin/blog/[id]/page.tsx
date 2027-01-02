import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/features/blog/post.css";
import { PostEditor } from "@/features/blog/components/PostEditor";
import { postFont } from "@/features/blog/fonts";
import { getPostForAdmin } from "@/features/blog/queries";
import { tvFonts } from "@/features/marketing/lib/fonts";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Edit post" };
export const dynamic = "force-dynamic";

export default async function AdminBlogEditPage({ params }: { params: { id: string } }) {
  await requireAdmin();
  const post = await getPostForAdmin(params.id);
  if (!post) notFound();
  return (
    <div className={`${tvFonts} ${postFont}`}>
      <PostEditor post={post} />
    </div>
  );
}
