"""Citation formatting utilities for supported academic styles."""

from datetime import datetime
import re
from typing import Dict, List, Optional


class CitationFormatter:
    """Format references in APA, MLA, Chicago, or IEEE styles."""

    SUPPORTED_STYLES = ("apa", "mla", "chicago", "ieee")

    def _validate_style(self, style: str) -> str:
        normalized = style.strip().lower()
        if normalized not in self.SUPPORTED_STYLES:
            allowed = ", ".join(self.SUPPORTED_STYLES)
            raise ValueError(f"Unsupported citation style {style!r}. Supported: {allowed}.")
        return normalized

    def format_apa(self, url: str, title: str = "", author: str = "", date: str = "") -> str:
        if author and date:
            return f"{author} ({date}). {title}. Retrieved from {url}"
        if title:
            return f"{title}. (n.d.). Retrieved from {url}"
        return f"Retrieved from {url}"

    def format_mla(self, url: str, title: str = "", author: str = "", date: str = "") -> str:
        parts = []
        if author:
            parts.append(author)
        if title:
            parts.append(f'"{title}"')
        if date:
            parts.append(date)
        parts.append(f"Web. {datetime.now().strftime('%d %b. %Y')}")
        parts.append(f"<{url}>")
        return ". ".join(parts)

    def format_chicago(self, url: str, title: str = "", author: str = "", date: str = "") -> str:
        if author:
            return f'{author}. "{title}." Accessed {datetime.now().strftime("%B %d, %Y")}. {url}.'
        return f'"{title}." Accessed {datetime.now().strftime("%B %d, %Y")}. {url}.'

    def format_ieee(self, url: str, title: str = "", author: str = "", date: str = "") -> str:
        if author:
            return f'{author}, "{title}," {url}, accessed {datetime.now().strftime("%B %d, %Y")}.'
        return f'"{title}," {url}, accessed {datetime.now().strftime("%B %d, %Y")}.'

    def format_references_section(
        self,
        urls: List[str],
        style: str = "apa",
        search_results: Optional[List] = None,
    ) -> str:
        normalized = self._validate_style(style)
        url_metadata: Dict[str, Dict[str, str]] = {}
        if search_results:
            for result in search_results:
                url = getattr(result, "url", None)
                if url:
                    url_metadata[url] = {
                        "title": getattr(result, "title", "") or "",
                        "snippet": getattr(result, "snippet", "") or "",
                    }

        formatter = {
            "apa": self.format_apa,
            "mla": self.format_mla,
            "chicago": self.format_chicago,
            "ieee": self.format_ieee,
        }[normalized]

        return "\n".join(
            f"{i}. {formatter(url, url_metadata.get(url, {}).get('title', ''))}"
            for i, url in enumerate(urls, 1)
        )

    def update_report_citations(
        self,
        report_content: str,
        style: str = "apa",
        search_results: Optional[List] = None,
    ) -> str:
        normalized = self._validate_style(style)
        references_match = re.search(
            r"## References\n\n(.*?)(?=\n##|\Z)",
            report_content,
            re.DOTALL,
        )
        if not references_match:
            return report_content

        raw_urls = re.findall(r"https?://[^\s\)\>]+", references_match.group(1))
        urls = [u.rstrip(".,;:") for u in raw_urls if u.rstrip(".,;:")]
        if not urls:
            return report_content

        new_references = (
            f"## References\n\n{self.format_references_section(urls, normalized, search_results)}"
        )
        return re.sub(
            r"## References\n\n.*?(?=\n##|\Z)",
            new_references,
            report_content,
            flags=re.DOTALL,
        )
