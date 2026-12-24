const LATEX_CMD_RE =
  /\\(?:frac|dfrac|tfrac|sqrt|int|iint|oint|sum|prod|partial|nabla|alpha|beta|gamma|delta|epsilon|varepsilon|theta|vartheta|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|infty|cdot|times|div|pm|mp|leq|geq|neq|approx|equiv|sim|propto|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|tilde|hat|bar|vec|dot|ddot|overline|underline|mathcal|mathbb|mathrm|mathbf|text|left|right|langle|rangle|bra|ket)\b/;

/**
 * Normalize LaTeX math delimiters (`\(...\)`, `\[...\]`, and parenthesized
 * LaTeX expressions) into `$...$` / `$$...$$` for remark-math + rehype-katex,
 * while preserving code blocks/spans, existing `$...$`/`$$...$$` blocks, and
 * escaping literal currency `$`.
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

      const stashedMath: string[] = [];
      const stash = (expr: string): string => {
        const token = `@@MATH_SPAN_${stashedMath.length}@@`;
        stashedMath.push(expr);
        return token;
      };

      let out = segment;

      // 1. Convert \[ ... \] display math into $$ ... $$ blocks.
      out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr: string) => {
        const trimmed = expr.trim();
        return trimmed ? `\n$$\n${trimmed}\n$$\n` : "";
      });

      // 2. Convert \( ... \) inline math into $...$.
      out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr: string) => {
        const trimmed = expr.trim();
        return trimmed ? `$${trimmed}$` : "";
      });

      // 3. Stash display math $$...$$ (including multi-line blocks) BEFORE
      //    currency escaping or parenthesized-LaTeX detection runs.
      out = out.replace(/\$\$([\s\S]+?)\$\$/g, (match) => stash(match));

      // 4. Escape currency amounts like "$100" or "$4.5B" when they aren't math,
      //    so two prices in one paragraph don't pair as an inline math span.
      out = out.replace(
        /(?<![\\$])\$(?=\d[\d,.]*(?:\s*(?:[KMBTkmbt]|million|billion|trillion|thousand|hundred|percent|%)\b)?(?![^$\n]*[=^_\\]))/g,
        "\\$"
      );

      // 5. Stash existing inline math $...$ so inner parentheses like
      //    `\left(1-\frac{2GM}{c^2 r}\right)` are never wrapped in extra `$`.
      out = out.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (match) => stash(match));

      // 6. Convert remaining parenthesized expressions containing explicit LaTeX
      //    commands (e.g. `(S = -\frac{1}{...})` or `(\alpha'/R)`).
      out = out.replace(
        /\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)/g,
        (fullMatch: string, inner: string) => {
          if (!LATEX_CMD_RE.test(inner)) {
            return fullMatch;
          }
          const trimmed = inner.trim();
          return trimmed ? `$${trimmed}$` : fullMatch;
        }
      );

      // 7. Restore all stashed $$...$$ and $...$ math spans.
      if (stashedMath.length > 0) {
        out = out.replace(/@@MATH_SPAN_(\d+)@@/g, (_, idxStr: string) => {
          return stashedMath[Number(idxStr)] ?? "";
        });
      }

      return out;
    })
    .join("");
}
