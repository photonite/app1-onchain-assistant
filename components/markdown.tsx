import { Children, cloneElement, isValidElement, type ReactNode } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AddressChip } from "./web3";

const HEX = /(0x[a-fA-F0-9]{64}|0x[a-fA-F0-9]{40})(?![a-fA-F0-9])/g;

// Turns raw addresses / tx hashes in text into chips with copy + explorer buttons.
function linkify(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === "string") {
      const parts = child.split(HEX);
      if (parts.length === 1) return child;
      return parts.map((part, i) =>
        i % 2 === 1 ? <AddressChip key={i} value={part} kind={part.length === 66 ? "tx" : "address"} /> : part,
      );
    }
    if (isValidElement<{ children?: ReactNode }>(child) && typeof child.type === "string" && child.type !== "code" && child.type !== "a") {
      return cloneElement(child, undefined, linkify(child.props.children));
    }
    return child;
  });
}

const components: Components = {
  p: ({ children, ...props }) => <p className="my-2 first:mt-0 last:mb-0" {...props}>{linkify(children)}</p>,
  strong: (props) => <strong className="font-semibold" {...props} />,
  a: (props) => (
    <a
      className="break-all text-accent-to underline underline-offset-2"
      target="_blank"
      rel="noopener noreferrer"
      {...props}
    />
  ),
  li: ({ children, ...props }) => <li {...props}>{linkify(children)}</li>,
  ul: (props) => <ul className="my-2 list-disc space-y-1 pl-5" {...props} />,
  ol: (props) => <ol className="my-2 list-decimal space-y-1 pl-5" {...props} />,
  h1: (props) => <h1 className="mb-2 mt-4 text-lg font-semibold first:mt-0" {...props} />,
  h2: (props) => <h2 className="mb-2 mt-4 text-base font-semibold first:mt-0" {...props} />,
  h3: (props) => <h3 className="mb-1 mt-3 font-semibold first:mt-0" {...props} />,
  blockquote: (props) => (
    <blockquote className="my-2 border-l-2 border-line pl-3 text-muted" {...props} />
  ),
  hr: () => <hr className="my-3 border-line" />,
  // Inline code; block code is restyled by the `pre` wrapper below.
  code: ({ children, className, ...props }) => {
    const text = typeof children === "string" ? children.trim() : "";
    if (!className && /^(0x[a-fA-F0-9]{64}|0x[a-fA-F0-9]{40})$/.test(text)) {
      return <AddressChip value={text} kind={text.length === 66 ? "tx" : "address"} />;
    }
    return (
      <code className={`break-words rounded bg-surface-3 px-1 py-0.5 font-mono text-[0.85em] ${className ?? ""}`} {...props}>
        {children}
      </code>
    );
  },
  pre: (props) => (
    <pre
      className="my-2 overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 text-sm [&_code]:break-normal [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[1em]"
      {...props}
    />
  ),
  table: (props) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...props} />
    </div>
  ),
  th: (props) => (
    <th className="border border-line bg-surface px-2 py-1 text-left font-semibold" {...props} />
  ),
  td: ({ children, ...props }) => (
    <td className="border border-line px-2 py-1" {...props}>
      {linkify(children)}
    </td>
  ),
};

export function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </ReactMarkdown>
  );
}
