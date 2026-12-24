"""Source credibility scoring and safety filtering for retrieved web URLs."""

import logging
import re
from typing import Any, Dict, List
from urllib.parse import urlparse

logger = logging.getLogger(__name__)

BLOCKED_ADULT_TLDS = (".xxx", ".porn", ".sex", ".adult", ".sexy")

BLOCKED_ADULT_HOSTS = frozenset({
    "xnxx",
    "xvideos",
    "pornhub",
    "xhamster",
    "redtube",
    "youporn",
    "tube8",
    "spankbang",
    "chaturbate",
    "stripchat",
    "livejasmin",
    "bongacams",
    "myfreecams",
    "onlyfans",
    "brazzers",
    "bangbros",
    "naughtyamerica",
    "rule34",
    "e-hentai",
    "nhentai",
    "hanime",
    "hentaihaven",
    "erome",
    "motherless",
    "efukt",
    "beeg",
    "txxx",
    "hclips",
    "upornia",
    "gotporn",
    "drtuber",
    "tnaflix",
    "sunporno",
    "porntrex",
    "eporner",
    "hqporner",
    "fuq",
})

BLOCKED_ADULT_EXACT_DOMAINS = frozenset({"porn.com", "sex.com", "xxx.com"})

BLOCKED_ADULT_TEXT_RE = re.compile(
    r"\b(free porn|porno movies|xxx pics|porn videos|pussy in porno|live sex cams|cam girls|amateur porn|hardcore porn|hentai tube)\b",
    re.IGNORECASE,
)


def _extract_host(url: str) -> str:
    """Return lowercase hostname without port from a URL."""
    if not url:
        return ""
    return (urlparse(url).netloc or "").split(":")[0].lower()


def _matches_trusted_domain(host: str, trusted: str) -> bool:
    """Match domain suffixes/hosts at label boundaries to avoid partial substring matches."""
    if not host:
        return False
    if trusted.startswith("."):
        return host.endswith(trusted)
    return host == trusted or host.endswith(f".{trusted}")


def is_blocked_nsfw(url: str, title: str = "", snippet: str = "") -> bool:
    """Return True if a URL or its search metadata clearly indicates explicit adult/NSFW hosting."""
    host = _extract_host(url)
    if host:
        if host.endswith(BLOCKED_ADULT_TLDS) or host in BLOCKED_ADULT_EXACT_DOMAINS:
            return True
        if any(host.endswith(f".{dom}") for dom in BLOCKED_ADULT_EXACT_DOMAINS):
            return True
        labels = [lbl for lbl in host.split(".") if lbl]
        if any(lbl in BLOCKED_ADULT_HOSTS for lbl in labels):
            return True

    metadata = f"{title} {snippet}".strip()
    if metadata and BLOCKED_ADULT_TEXT_RE.search(metadata):
        return True
    return False


class CredibilityScorer:
    """Score search result URLs by domain authority and structural signals."""

    TRUSTED_DOMAINS = {
        ".edu", ".ac.uk", ".ac.in", ".edu.in", ".edu.au", ".ac.jp",
        ".gov", ".gov.uk", ".gov.au", ".gov.ca", ".gov.in", ".europa.eu",
        "bbc.com", "bbc.co.uk", "reuters.com", "ap.org", "npr.org",
        "theguardian.com", "nytimes.com", "washingtonpost.com", "wsj.com",
        "ft.com", "economist.com", "bloomberg.com", "cnbc.com", "dw.com",
        "arxiv.org", "scholar.google.com", "semanticscholar.org",
        "ncbi.nlm.nih.gov", "nih.gov", "nature.com", "sciencedirect.com",
        "springer.com", "wiley.com", "ieee.org", "jstor.org", "plos.org",
        "sciencemag.org", "cell.com", "who.int", "cdc.gov", "mayoclinic.org",
        "un.org", "worldbank.org", "imf.org", "oecd.org", "pewresearch.org",
        "scientificamerican.com", "newscientist.com", "technologyreview.com",
        "arstechnica.com", "wired.com", "wikipedia.org", "britannica.com",
        "data.gov", "statista.com",
    }

    SUSPICIOUS_PATTERNS = (
        r"\.(xyz|tk|ml|ga|cf|gq|xxx|porn|sex|adult|sexy)$",
        r"bit\.ly|tinyurl|t\.co",
        r"blogspot|wordpress\.com",
    )

    def score_url(self, url: str) -> Dict[str, Any]:
        """Score a single URL on a 0-100 scale."""
        if not url:
            return {"score": 0, "factors": ["No URL"], "level": "low", "domain": ""}

        try:
            parsed = urlparse(url)
            domain = _extract_host(url)

            if is_blocked_nsfw(url):
                return {
                    "score": 0,
                    "factors": ["Blocked explicit/NSFW domain"],
                    "level": "blocked",
                    "domain": domain,
                }

            score = 50
            factors: List[str] = []

            is_trusted = False
            for trusted in self.TRUSTED_DOMAINS:
                if _matches_trusted_domain(domain, trusted):
                    score += 30
                    factors.append(f"Trusted domain: {trusted}")
                    is_trusted = True
                    break

            is_suspicious = False
            for pattern in self.SUSPICIOUS_PATTERNS:
                if re.search(pattern, domain):
                    score -= 20
                    factors.append("Low-authority host pattern")
                    is_suspicious = True
                    break

            if parsed.scheme == "https":
                score += 5
                factors.append("HTTPS enabled")
            else:
                score -= 10
                factors.append("No HTTPS")

            if not is_trusted and not is_suspicious and len(domain.split(".")) > 3:
                score -= 5
                factors.append("Complex subdomain structure")

            if any(p in parsed.path for p in ("/papers/", "/research/", "/publications/")):
                score += 10
                factors.append("Research path")

            score = max(0, min(100, score))
            level = "high" if score >= 70 else "medium" if score >= 40 else "low"

            return {
                "score": score,
                "factors": factors or ["Standard domain"],
                "level": level,
                "domain": domain,
            }
        except Exception as exc:
            logger.warning("Error scoring URL %s: %s", url, exc)
            return {"score": 30, "factors": ["Scoring error"], "level": "low", "domain": ""}

    def score_search_results(self, results: List) -> List[Dict[str, Any]]:
        """Score and sort a list of search results (highest credibility first)."""
        scored = []
        for result in results:
            url = result.url if hasattr(result, "url") else (result.get("url", "") if isinstance(result, dict) else str(result))
            scored.append({"result": result, "credibility": self.score_url(url)})

        scored.sort(key=lambda item: item["credibility"]["score"], reverse=True)
        return scored
