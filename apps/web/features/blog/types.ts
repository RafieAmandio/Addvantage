export interface PostSummary {
  slug: string;
  title: string;
  subtitle: string;
  coverUrl: string | null;
  /** The first chart, cut down for a cover. Parsed where it is drawn. */
  coverChart: unknown;
  author: string;
  readingMinutes: number;
  publishedAt: string | null;
}

/** A node of the editor's document (Tiptap JSON). */
export interface DocNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: DocNode[];
}

export interface Post extends PostSummary {
  body: DocNode;
  updatedAt: string;
}

export interface AdminPostSummary extends PostSummary {
  id: string;
  published: boolean;
  updatedAt: string;
}

export interface AdminPost extends AdminPostSummary {
  body: DocNode;
}
