"""Source credibility scoring based on domain authority and URL signals."""

import logging
import re
from typing import Any, Dict, List
from urllib.parse import urlparse

logger = logging.getLogger(__name__)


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
        r"\.(xyz|tk|ml|ga|cf|gq)$",
        r"bit\.ly|tinyurl|t\.co",
        r"blogspot|wordpress\.com",
    )

    def score_url(self, url: str) -> Dict[str, Any]:
        """Score a single URL on a 0-100 scale."""
        if not url:
            return {"score": 0, "factors": ["No URL"], "level": "low", "domain": ""}

        score = 50
        factors: List[str] = []

        try:
            parsed = urlparse(url)
            domain = parsed.netloc.lower()

            is_trusted = False
            for trusted in self.TRUSTED_DOMAINS:
                if trusted in domain:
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
