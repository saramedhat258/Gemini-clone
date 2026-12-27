/* eslint-disable react/prop-types */
import { useState } from "react";

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="md-code-block" dir="ltr">
      <div className="md-code-header">
        <span className="md-code-lang">{language || "code"}</span>
        <button
          type="button"
          className="md-copy-btn"
          onClick={handleCopy}
          aria-label="Copy code"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text, keyPrefix = "in") {
  const tokens = [];
  // Matches: **bold**, *italic*, `inline code`, [label](https://url)
  const regex =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code key={key} className="md-inline-code" dir="ltr">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      tokens.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        tokens.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        tokens.push(token);
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function renderTextSegment(segment, segKey) {
  const lines = segment.split("\n");
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(<hr key={`${segKey}-hr-${i}`} className="md-hr" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const Tag = `h${Math.min(level + 2, 6)}`;
      elements.push(
        <Tag key={`${segKey}-h-${i}`} className="md-heading" dir="auto">
          {renderInline(headingMatch[2], `${segKey}-hi-${i}`)}
        </Tag>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      elements.push(
        <blockquote key={`${segKey}-bq-${i}`} className="md-blockquote" dir="auto">
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql, `${segKey}-bqi-${i}-${qi}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i++;
      }
      elements.push(
        <ul key={`${segKey}-ul-${i}`} className="md-list" dir="auto">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `${segKey}-uli-${i}-${li}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      elements.push(
        <ol key={`${segKey}-ol-${i}`} className="md-list" dir="auto">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `${segKey}-oli-${i}-${li}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (combine consecutive non-block lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s+|[-*+]\s+|\d+\.\s+|>\s?|(-{3,}|\*{3,}|_{3,})$)/.test(
        lines[i].trim()
      )
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    elements.push(
      <p key={`${segKey}-p-${i}`} className="md-paragraph" dir="auto">
        {paraLines.map((pl, pi) => (
          <span key={pi}>
            {pi > 0 && <br />}
            {renderInline(pl, `${segKey}-pi-${i}-${pi}`)}
          </span>
        ))}
      </p>
    );
  }

  return elements;
}

export default function MarkdownRenderer({ content }) {
  if (!content) return null;

  // Split by fenced code blocks ```lang ... ```
  const parts = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;
  let match;
  let blockIdx = 0;

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = content.slice(lastIndex, match.index);
      parts.push(
        <div key={`txt-${blockIdx++}`}>
          {renderTextSegment(textChunk, `s-${blockIdx}`)}
        </div>
      );
    }
    parts.push(
      <CodeBlock
        key={`code-${blockIdx++}`}
        language={match[1]}
        code={match[2].replace(/\n$/, "")}
      />
    );
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < content.length) {
    const rest = content.slice(lastIndex);
    parts.push(
      <div key={`txt-${blockIdx++}`}>
        {renderTextSegment(rest, `s-${blockIdx}`)}
      </div>
    );
  }

  return <div className="md-content">{parts}</div>;
}
