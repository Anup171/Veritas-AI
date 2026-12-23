const LATEX_CMD_RE =
  /\\(?:frac|dfrac|tfrac|sqrt|int|iint|oint|sum|prod|partial|nabla|alpha|beta|gamma|delta|epsilon|varepsilon|theta|vartheta|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|infty|cdot|times|div|pm|mp|leq|geq|neq|approx|equiv|sim|propto|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|tilde|hat|bar|vec|dot|ddot|overline|underline|mathcal|mathbb|mathrm|mathbf|text|left|right|langle|rangle|bra|ket)\b/;

/**
 * Normalize LaTeX math delimiters (`\(...\)`, `\[...\]`, and parenthesized
 * LaTeX expressions) into `$...$` / `$$...$$` for remark-math + rehype-katex,
 * while preserving code blocks/inline code and escaping literal currency `$`.
 */
export function preprocessMathMarkdown(markdown: string): string {
  if (!markdown) return markdown;

  // Split out fenced code blocks and inline code spans so code is untouched.
  const segments = markdown.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g);

  return segments
    .map((segment, index) => {
      if (index % 2 === 1) {
        return segment;
      }

      let out = segment;

      // 1. Convert \[ ... \] display math into $$ ... $$ blocks.
      out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr: string) => {
        const trimmed = expr.trim();
        return `\n$$\n${trimmed}\n$$\n`;
      });

      // 2. Convert \( ... \) inline math into $...$ (trim outer spaces for remark-math).
      out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr: string) => {
        const trimmed = expr.trim();
        return trimmed ? `$${trimmed}$` : "";
      });

      // 3. Escape currency amounts like "$100" or "$4.5B" when they aren't math,
      //    so two prices in one paragraph don't pair as an inline math span.
      out = out.replace(
        /(?<![\\$])\$(?=\d[\d,.]*(?:\s*(?:[KMBTkmbt]|million|billion|trillion|thousand|hundred|percent|%)\b)?(?![^$\n]*[=^_\\]))/g,
        "\\$"
      );

      // 4. Convert parenthesized expressions containing explicit LaTeX commands
      //    (e.g. `(S = -\frac{1}{...})` or `(\alpha'/R)`) that weren't wrapped in `$`.
      out = out.replace(
        /\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)/g,
        (fullMatch: string, inner: string, offset: number, source: string) => {
          if (!LATEX_CMD_RE.test(inner)) {
            return fullMatch;
          }
          // Skip if already wrapped inside $...$ on the same line.
          const lineStart = source.lastIndexOf("\n", offset) + 1;
          const beforeOnLine = source.slice(lineStart, offset);
          const unescapedDollars = (beforeOnLine.match(/(?<!\\)\$/g) || []).length;
          if (unescapedDollars % 2 === 1) {
            return fullMatch;
          }
          const trimmed = inner.trim();
          return trimmed ? `$${trimmed}$` : fullMatch;
        }
      );

      return out;
    })
    .join("");
}
