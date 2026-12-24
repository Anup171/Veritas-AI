"""Stateless in-memory report renderers for Markdown, HTML (with KaTeX), and plain text."""

from datetime import datetime
import html as html_lib
import re

import markdown


class ReportExporter:
    """Render research reports into Markdown, styled HTML, or plain text."""

    SUPPORTED_FORMATS = ("markdown", "md", "html", "txt")

    def render_html(self, content: str) -> str:
        normalized = re.sub(r"\\\[([\s\S]+?)\\\]", lambda m: f"\n$$\n{m.group(1).strip()}\n$$\n", content)
        normalized = re.sub(r"\\\(([\s\S]+?)\\\)", lambda m: f"${m.group(1).strip()}$", normalized)

        math_tokens: list[str] = []

        def _stash_math(match: re.Match[str]) -> str:
            math_tokens.append(html_lib.escape(match.group(0), quote=False))
            return f"@@MATH_TOKEN_{len(math_tokens) - 1}@@"

        stashed = re.sub(r"\$\$[\s\S]+?\$\$|\$[^$\n]+?\$", _stash_math, normalized)
        html_content = markdown.markdown(stashed, extensions=["extra", "codehilite", "tables"])
        for idx, token in enumerate(math_tokens):
            html_content = html_content.replace(f"@@MATH_TOKEN_{idx}@@", token)

        return f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Research Report</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
    <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
    <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"
        onload="renderMathInElement(document.body, {{delimiters: [{{left: '$$', right: '$$', display: true}}, {{left: '$', right: '$', display: false}}]}});"></script>
    <style>
        body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; max-width: 900px; margin: 0 auto; padding: 20px; color: #333; background: #fff; }}
        h1 {{ color: #2c3e50; border-bottom: 3px solid #3498db; padding-bottom: 10px; }}
        h2 {{ color: #34495e; margin-top: 30px; border-bottom: 2px solid #ecf0f1; padding-bottom: 5px; }}
        h3 {{ color: #555; margin-top: 25px; }}
        code {{ background: #f4f4f4; padding: 2px 6px; border-radius: 3px; font-family: monospace; }}
        pre {{ background: #f4f4f4; padding: 15px; border-radius: 5px; overflow-x: auto; }}
        blockquote {{ border-left: 4px solid #3498db; margin: 0; padding-left: 20px; color: #666; }}
        table {{ border-collapse: collapse; width: 100%; margin: 20px 0; }}
        th, td {{ border: 1px solid #ddd; padding: 12px; text-align: left; }}
        th {{ background: #3498db; color: #fff; }}
        a {{ color: #3498db; text-decoration: none; }}
        a:hover {{ text-decoration: underline; }}
        .footer {{ margin-top: 40px; padding-top: 20px; border-top: 1px solid #ecf0f1; color: #7f8c8d; font-size: 0.9em; }}
    </style>
</head>
<body>
    {html_content}
    <div class="footer">
        <p>Generated on {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}</p>
    </div>
</body>
</html>"""

    def render_txt(self, content: str) -> str:
        text = re.sub(r"^#+\s+", "", content, flags=re.MULTILINE)
        text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
        text = re.sub(r"\*([^*]+)\*", r"\1", text)
        text = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", text)
        text = re.sub(r"```[^`]+```", "", text, flags=re.DOTALL)
        return re.sub(r"`([^`]+)`", r"\1", text)

    def render(self, content: str, format: str = "markdown") -> str:
        fmt = format.strip().lower()
        if fmt in ("markdown", "md"):
            return content
        if fmt == "html":
            return self.render_html(content)
        if fmt == "txt":
            return self.render_txt(content)
        raise ValueError(f"Unsupported format: {format}. Supported: {self.SUPPORTED_FORMATS}")
