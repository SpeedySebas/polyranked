"""Check the site against the look and writing rules in AGENTS.md.

    python tools/check_site.py

Run it before merging. It stays out of the publish workflow, so a stray dash can't stop ranking updates.
"""
from html.parser import HTMLParser
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
PAGE = "site/template.html"
STYLE = "site/assets/site.css"
SCRIPTS = ["site/live-updates.js", *(f"site/assets/{name}.js" for name in ("site", "tracks", "how", "rules", "track", "road3d", "road-flat", "car3d", "car-pictures"))]
METHOD = "power_rankings/METHODOLOGY.md"

WRITING = {
    "banned word": r"\b(epistemic|living scoreboard|conquer|frontier|delv|landscape|robust|comprehensive|paradigm|nuance|testament|leverag|canonical"
                   r"|rigorous|verifiable proof|explicit|ceiling|versatil|mastery|archetype|synthes|ecosystem|competitor|sustained|dynamic|elite)\w*",
    "long dash": r"[\u2012-\u2015]",
    "'not just' phrasing": r"\b(not|isn't|aren't|more than) (just|only|merely)\b",
    "talks about the writing": r"\bplain english\b|\bno fluff\b|\bsimply put\b",
    "emoji or symbol icon": r"[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF]",
    "list item that opens in bold": r"<li>\s*<(b|strong)>|^\s*[-*] \*\*",
}
LOOK = {
    "gradient": r"gradient\(",
    "shadow, glow or blur": r"box-shadow|text-shadow|drop-shadow|blur\(|backdrop-filter",
    "rounded corners": r"border-radius:(?!\s*0\s*[;}])",
    "colored side border": r"border-(left|right):[^;]*solid",
    "keyframe animation": r"@keyframes",
    "scroll effect": r"IntersectionObserver",
    "banned font": r"\bInter\b|DM Sans|Space Grotesk|Fraunces|JetBrains Mono|fonts\.googleapis",
}
NAMES_WITH_NUMBERS = r"Best 6|Best 15|Top 5s"


class VisibleText(HTMLParser):
    """Collect what visitors read, with line numbers. Row counts in menus are controls, so options are skipped.

    The intro is skipped too: its numbers are about older rankings. So are the formulas, where only fixed parts are typed.
    """
    SKIP = {"script", "style", "svg", "option", "title", "dl"}

    def __init__(self):
        super().__init__()
        self.inside = []
        self.found = []

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP or self.inside and tag == "div" or ("class", "intro") in attrs:
            self.inside.append(tag)
        for name, value in attrs:
            if name in ("title", "placeholder", "aria-label") and value:
                self.found.append((self.getpos()[0], value))

    def handle_endtag(self, tag):
        if self.inside and self.inside[-1] == tag:
            self.inside.pop()

    def handle_data(self, data):
        if not self.inside and data.strip():
            self.found.append((self.getpos()[0], data))


def search(path, rules):
    text = (ROOT / path).read_text(encoding="utf-8")
    for name, pattern in rules.items():
        for match in re.finditer(pattern, text, re.I | re.M):
            yield path, text.count("\n", 0, match.start()) + 1, name, match.group(0).strip()


def typed_numbers():
    parser = VisibleText()
    parser.feed((ROOT / PAGE).read_text(encoding="utf-8"))
    for line, text in parser.found:
        left = re.sub(NAMES_WITH_NUMBERS, "", text)
        if re.search(r"\d", left):
            yield PAGE, line, "number typed into the page", " ".join(text.split())[:60]


def main():
    problems = [problem for path in (PAGE, *SCRIPTS, METHOD) for problem in search(path, WRITING)]
    problems += [problem for path in (PAGE, STYLE, *SCRIPTS) for problem in search(path, LOOK)]
    problems += typed_numbers()
    for path, line, name, text in problems:
        print(f"{path}:{line}: {name}: {text}")
    print(f"{len(problems)} problems" if problems else "Site copy and styles follow the rules")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
