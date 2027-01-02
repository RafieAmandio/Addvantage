import { Fragment, type ReactNode } from "react";
import { ChartFigure } from "@/features/blog/components/ChartFigure";
import type { DocNode } from "@/features/blog/types";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Only links a reader can safely follow. */
export const safeHref = (v: unknown) => (/^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(str(v)) ? str(v) : null);

function Text({ node }: { node: DocNode }) {
  return (node.marks ?? []).reduce<ReactNode>((inner, mark) => {
    switch (mark.type) {
      case "bold":
        return <strong>{inner}</strong>;
      case "italic":
        return <em>{inner}</em>;
      case "underline":
        return <u>{inner}</u>;
      case "strike":
        return <s>{inner}</s>;
      case "code":
        return <code>{inner}</code>;
      case "link": {
        const href = safeHref(mark.attrs?.href);
        if (!href) return inner;
        return /^http/i.test(href) ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {inner}
          </a>
        ) : (
          <a href={href}>{inner}</a>
        );
      }
      default:
        return inner;
    }
  }, node.text);
}

/** The editor's document as React. Nothing is injected as HTML, and a node it does not know shows its text. */
export function PostBody({ nodes }: { nodes: DocNode[] | undefined }): ReactNode {
  return nodes?.map((n, i) => <Node key={i} node={n} />);
}

function Node({ node }: { node: DocNode }): ReactNode {
  const inner = <PostBody nodes={node.content} />;
  switch (node.type) {
    case "text":
      return <Text node={node} />;
    case "paragraph":
      return node.content?.length ? <p>{inner}</p> : null;
    case "heading":
      return node.attrs?.level === 3 ? <h3>{inner}</h3> : <h2>{inner}</h2>;
    case "blockquote":
      return <blockquote>{inner}</blockquote>;
    case "bulletList":
      return <ul>{inner}</ul>;
    case "orderedList":
      return <ol start={typeof node.attrs?.start === "number" ? node.attrs.start : undefined}>{inner}</ol>;
    case "listItem":
      return <li>{inner}</li>;
    case "codeBlock":
      return (
        <pre>
          <code>{inner}</code>
        </pre>
      );
    case "hardBreak":
      return <br />;
    case "horizontalRule":
      return <hr />;
    case "image": {
      const src = str(node.attrs?.src);
      if (!/^https?:\/\//.test(src)) return null;
      const caption = str(node.attrs?.alt);
      return (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={caption} loading="lazy" />
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      );
    }
    case "chart":
      return <ChartFigure attrs={node.attrs} />;
    default:
      return <Fragment>{inner}</Fragment>;
  }
}
