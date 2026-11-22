from __future__ import annotations

import re

import nh3
import tinycss2

ALLOWED_TAGS = {
    "a",
    "abbr",
    "audio",
    "b",
    "blockquote",
    "br",
    "caption",
    "code",
    "col",
    "colgroup",
    "div",
    "em",
    "figcaption",
    "figure",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "iframe",
    "img",
    "li",
    "ol",
    "p",
    "pre",
    "s",
    "section",
    "small",
    "source",
    "span",
    "strong",
    "table",
    "tbody",
    "td",
    "tfoot",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
    "video",
}

DATA_ATTRIBUTES = {
    "class",
    "id",
    "title",
    "data-cms-dynamic",
    "data-cms-global-block",
    "data-cms-instance",
    "data-limit",
    "data-layout",
    "data-collection",
    "data-artwork",
    "data-cta-label",
    "data-cta-url",
    "data-theme",
    "data-align",
}

ALLOWED_ATTRIBUTES = {
    "*": DATA_ATTRIBUTES,
    "a": {"href", "target", "rel", "title"},
    "img": {"src", "alt", "width", "height", "loading"},
    "audio": {"src", "controls", "preload", "loop", "muted"},
    "video": {
        "src",
        "controls",
        "poster",
        "preload",
        "loop",
        "muted",
        "playsinline",
        "width",
        "height",
    },
    "source": {"src", "type", "media"},
    "iframe": {
        "src",
        "width",
        "height",
        "title",
        "allow",
        "allowfullscreen",
        "loading",
        "referrerpolicy",
    },
    "table": {"class"},
    "td": {"colspan", "rowspan", "headers"},
    "th": {"colspan", "rowspan", "scope", "headers"},
}

ALLOWED_URL_SCHEMES = {"http", "https", "mailto", "tel"}

_DANGEROUS_CSS = re.compile(
    r"(expression\s*\(|javascript\s*:|vbscript\s*:|behavior\s*:|-moz-binding)",
    re.IGNORECASE,
)


def sanitize_html(value: str | None) -> str:
    if not value:
        return ""
    return nh3.clean(
        value,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        url_schemes=ALLOWED_URL_SCHEMES,
        link_rel=None,
    )


def _sanitize_declaration(declaration) -> str | None:
    if declaration.type != "declaration":
        return None
    name = (declaration.name or "").lower()
    if name in {"behavior", "-moz-binding"}:
        return None
    value = tinycss2.serialize(declaration.value).strip()
    if _DANGEROUS_CSS.search(value):
        return None
    if "url(" in value.lower():
        lower = value.lower()
        # Les polices et images doivent rester en http(s) ou data:image.
        if "javascript:" in lower or "vbscript:" in lower:
            return None
    important = " !important" if declaration.important else ""
    return f"{name}: {value}{important};"


def _sanitize_rules(rules) -> str:
    out: list[str] = []
    for rule in rules:
        if rule.type == "whitespace":
            continue
        if rule.type == "comment":
            continue
        if rule.type == "at-rule":
            name = (rule.lower_at_keyword or "").lower()
            if name in {"import", "charset", "namespace"}:
                continue
            if name in {"media", "supports", "keyframes", "-webkit-keyframes"}:
                content = _sanitize_rules(tinycss2.parse_rule_list(rule.content or []))
                out.append(f"@{name} {tinycss2.serialize(rule.prelude).strip()} {{{content}}}")
            elif name == "font-face":
                declarations = [
                    cleaned
                    for item in tinycss2.parse_declaration_list(rule.content or [])
                    if (cleaned := _sanitize_declaration(item))
                ]
                if declarations:
                    out.append("@font-face {" + "".join(declarations) + "}")
            continue
        if rule.type == "qualified-rule":
            prelude = tinycss2.serialize(rule.prelude).strip()
            if _DANGEROUS_CSS.search(prelude):
                continue
            declarations = [
                cleaned
                for item in tinycss2.parse_declaration_list(rule.content or [])
                if (cleaned := _sanitize_declaration(item))
            ]
            if declarations:
                out.append(f"{prelude} {{{''.join(declarations)}}}")
    return "\n".join(out)


def sanitize_css(value: str | None) -> str:
    if not value:
        return ""
    try:
        rules = tinycss2.parse_stylesheet(
            value, skip_comments=True, skip_whitespace=True
        )
        return _sanitize_rules(rules)
    except Exception:
        return ""


def expand_global_blocks(page) -> tuple[str, str]:
    """Remplace les placeholders de blocs globaux et retourne HTML + CSS."""
    html = sanitize_html(page.html)
    css_parts = [sanitize_css(page.css)]
    instances = page.block_instances.select_related("block").filter(detached=False)
    for instance in instances:
        block = instance.block
        if block.site_id and block.site_id != page.site_id:
            continue
        block_html = sanitize_html(block.html).strip()
        if not block_html:
            continue
        pattern = re.compile(
            rf"<([a-zA-Z0-9]+)([^>]*data-cms-global-block=[\"']{re.escape(str(block.pk))}[\"'][^>]*)>.*?</\1>",
            re.DOTALL,
        )
        html, replacements = pattern.subn(block_html, html)
        if replacements:
            css_parts.append(sanitize_css(block.css))
    return html, "\n".join(part for part in css_parts if part)
