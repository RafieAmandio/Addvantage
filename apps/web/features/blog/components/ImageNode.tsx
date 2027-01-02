"use client";

import Image from "@tiptap/extension-image";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";

function ImageBlock({ node, updateAttributes }: NodeViewProps) {
  return (
    <NodeViewWrapper as="figure">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={node.attrs.src} alt={node.attrs.alt ?? ""} />
      <input aria-label="Image caption" placeholder="Caption" className="tv-post-caption outline-none placeholder:text-tv-mutedesk" maxLength={300} value={node.attrs.alt ?? ""} onChange={(e) => updateAttributes({ alt: e.target.value })} />
    </NodeViewWrapper>
  );
}

/** An image with its caption under it. The caption is also the alt text. */
export const ImageExtension = Image.extend({ addNodeView: () => ReactNodeViewRenderer(ImageBlock) });
