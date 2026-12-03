#!/usr/bin/env python3
"""Prepare a read-only update report for the Spanish MikroDash pilot."""
import argparse
from difflib import SequenceMatcher
from html import escape, unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import urllib.request

UPSTREAM = "https://github.com/SecOps-7/MikroDash"
API = "https://api.github.com/repos/SecOps-7/MikroDash/releases/latest"
VERSION = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+\Z")
PATHS = ("web/src", "internal/areas", "internal/pages", "internal/reports",
         "internal/reportpdf", "internal/resource", "internal/server")
SKIP_TAGS = {"script", "style", "code", "kbd", "samp", "svg"}
TEXT_ATTRIBUTES = {"alt", "aria-label", "label", "placeholder", "title"}
TOKENS = re.compile(
    r'''/\*[\s\S]*?\*/|//[^\n]*|(?P<literal>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)'''
)
CONTEXT = re.compile(
    r"(?:\b(?:title|label|help|hint|description|placeholder|message|summary|"
    r"caption|tooltip|heading|textContent|innerText)\s*[:=]|"
    r"\b(?:uiText|confirm|statCard|setText|showError|showToast|writeJSONErr|"
    r"Errorf|NewError|Text|SetTitle)\s*\()[^;{}]*$",
    re.I,
)


def git(*args, check=True):
    return subprocess.run(["git", *args], check=check, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def candidate(value):
    value = " ".join(unescape(value).split())
    if len(value) < 3 or len(value) > 350 or not re.search(r"[A-Za-z]{2}", value):
        return ""
    if not re.search(r"\s", value) and (not value[0].isupper() or value.isupper()):
        return ""
    if value.startswith(("/", "http://", "https://", "{", "<")):
        return ""
    return value


class Markup(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.entries = {}
        self.skipped = []

    def add(self, value):
        if normalized := candidate(value):
            self.entries.setdefault(normalized, self.getpos()[0])

    def handle_starttag(self, tag, attrs):
        if tag in SKIP_TAGS:
            self.skipped.append(tag)
        if not self.skipped:
            for name, value in attrs:
                if name in TEXT_ATTRIBUTES and value:
                    self.add(value)

    def handle_endtag(self, tag):
        if self.skipped and self.skipped[-1] == tag:
            self.skipped.pop()

    def handle_data(self, data):
        if not self.skipped:
            self.add(data)


def messages(source, path):
    if path.endswith(".html"):
        parser = Markup()
        parser.feed(source)
        return parser.entries
    found = {}
    for token in TOKENS.finditer(source):
        literal = token.group("literal")
        if not literal:
            continue
        prefix = source[source.rfind("\n", 0, token.start()) + 1:token.start()]
        raw = literal[1:-1].replace(r"\n", " ").replace(r"\t", " ")
        raw = re.sub(r"""\\(['"`\\])""", r"\1", raw)
        line = source.count("\n", 0, token.start()) + 1
        if re.search(r"<[a-z][a-z0-9-]*(?:\s|>)", raw, re.I):
            parser = Markup()
            parser.feed(raw)
            for value, relative in parser.entries.items():
                found.setdefault(value, line + relative - 1)
        elif CONTEXT.search(prefix):
            if value := candidate(raw):
                found.setdefault(value, line)
    return found


def version(value):
    if not VERSION.fullmatch(value):
        raise ValueError(f"Etiqueta oficial inválida: {value!r}")
    return value


def latest_release():
    request = urllib.request.Request(API, headers={"Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return version(json.load(response)["tag_name"])


def upstream_ref(tag):
    ref = f"refs/tags/{tag}"
    fetched = git("fetch", "--no-tags", UPSTREAM + ".git", ref, check=False)
    if fetched.returncode:
        raise RuntimeError(f"No se pudo obtener la etiqueta oficial {tag}: {fetched.stderr.strip()}")
    return git("rev-parse", "FETCH_HEAD^{commit}").stdout.strip()


def read_file(ref, path):
    if not git("ls-tree", "--name-only", ref, "--", path).stdout:
        return ""
    return git("show", f"{ref}:{path}").stdout


def text_changes(base, target):
    paths = git("diff", "--name-only", "--no-renames", "-z", base, target, "--", *PATHS).stdout
    for path in filter(None, paths.split("\0")):
        if not path.endswith((".html", ".ts", ".go")) or "/gen/" in path or path.endswith("_test.go"):
            continue
        before = messages(read_file(base, path), path)
        after = messages(read_file(target, path), path)
        added = sorted(after.keys() - before.keys())
        removed = sorted(before.keys() - after.keys())
        pairs = []
        for old in removed:
            scores = [(SequenceMatcher(None, old, new, autojunk=False).ratio(), new)
                      for new in added]
            if scores:
                score, new = max(scores)
                if score >= 0.72:
                    pairs.append((score, old, new))
        used_old, used_new = set(), set()
        for _, old, new in sorted(pairs, reverse=True):
            if old in used_old or new in used_new:
                continue
            used_old.add(old)
            used_new.add(new)
            yield "Posible cambio", path, after[new], old, new
        for new in added:
            if new not in used_new:
                yield "Nuevo", path, after[new], "", new
        for old in removed:
            if old not in used_old:
                yield "Retirado", path, before[old], old, ""


def cell(text):
    return "<code>" + escape(str(text)).replace("|", "&#124;") + "</code>" if text else "—"


def main():
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("--pilot", default="origin/piloto-es/v0.8.89")
    arguments.add_argument("--base-tag", default="")
    arguments.add_argument("--output", required=True, type=Path)
    options = arguments.parse_args()

    tag = latest_release()
    target = upstream_ref(tag)
    pilot = git("rev-parse", "--verify", options.pilot + "^{commit}").stdout.strip()
    base = (upstream_ref(version(options.base_tag)) if options.base_tag
            else git("merge-base", pilot, target).stdout.strip())
    if git("merge-base", "--is-ancestor", base, target, check=False).returncode:
        raise ValueError("La base elegida debe ser un ancestro de la versión oficial.")

    changes = list(text_changes(base, target)) if base != target else []
    proposal = "Ensayo con base histórica" if options.base_tag else "Seguimiento de la rama piloto"
    lines = [
        f"# {proposal}", "",
        f"- Versión oficial comprobada [`{tag}`]({UPSTREAM}/releases/tag/{tag}).",
        f"- Base `{base[:12]}` y destino `{target[:12]}`.",
        f"- Rama piloto `{pilot[:12]}`.", "",
    ]
    if base == target:
        lines.append("El piloto ya contiene esta versión oficial.")
    else:
        counts = {state: sum(row[0] == state for row in changes)
                  for state in ("Nuevo", "Posible cambio", "Retirado")}
        lines += [
            f"**{counts['Nuevo']} nuevos · {counts['Posible cambio']} posibles cambios · "
            f"{counts['Retirado']} retirados**", "",
            f"[Comparar código oficial]({UPSTREAM}/compare/{base}...{target}). "
            "Los textos son candidatos. Revisa su contexto, las variables y la terminología "
            "antes de incorporarlos en una rama de ensayo.",
        ]
        if not options.base_tag:
            merge = git("merge-tree", "--write-tree", "--name-only", pilot, target, check=False)
            if merge.returncode not in (0, 1):
                raise RuntimeError(merge.stderr.strip())
            notes = [line for line in merge.stdout.splitlines() if line.startswith("CONFLICT")]
            lines += ["", "**Ensayo de fusión con Git.** " +
                      ("Hay conflictos para resolver." if merge.returncode else "Git puede fusionar los commits.")]
            lines += [f"- {cell(note)}" for note in notes]
        if changes:
            lines += ["", "| Estado | Archivo | Línea | Antes | Después |",
                      "| --- | --- | ---: | --- | --- |"]
            lines += [f"| {state} | {cell(path)} | {line} | {cell(old)} | {cell(new)} |"
                      for state, path, line, old, new in changes]
    options.output.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[:9]))


if __name__ == "__main__":
    main()
