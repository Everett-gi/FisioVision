"""Procura cada termo de termos-pt.tsv nas fontes e grava em que página ele aparece.

Uso: uv run --with pymupdf python tools/anatomia/localizar_termos.py
Termo não encontrado fica de fora do catálogo: o app mostra o nome em latim.
"""

import json
import pathlib
import re
import unicodedata

import pymupdf

ROOT = pathlib.Path(__file__).resolve().parents[2]
HERE = pathlib.Path(__file__).parent
GUIDE = "guia-aparelho-locomotor"
# No guia, "trapézio" é osso num capítulo e músculo em outro. Osso só vale no capítulo de ossos.
BONE_CHAPTER = range(10, 70)
# Músculo: as aulas tratam um a um, por região; o guia completa o que faltar.
MUSCLE_SOURCES = {
    "cabeca-e-pescoco": ["aula-5-morfofisiologia", GUIDE],
    "tronco": ["aula-6-morfofisiologia", GUIDE],
    "membros-superiores": ["aula-6-morfofisiologia", GUIDE],
    "membros-inferiores": ["aula-7-morfofisiologia", GUIDE],
}


def plain(text: str) -> str:
    """Minúsculas, sem acento e sem hífen de quebra de linha, para comparar sem perder ocorrência."""
    text = re.sub(r"-\s*\n\s*", "", text)
    text = unicodedata.normalize("NFKD", text.lower())
    return " ".join("".join(c for c in text if not unicodedata.combining(c)).split())


def load_pages() -> dict[str, list[tuple[str, str]]]:
    """Por fonte, uma tupla (texto, trechos em negrito) para cada página."""
    sources = json.loads((ROOT / "content/fontes.json").read_text(encoding="utf-8"))
    pages = {}
    for source in sources:
        if source["id"] != GUIDE and not source["id"].startswith("aula-"):
            continue
        with pymupdf.open(ROOT / "Fontes" / source["file"]["name"]) as doc:
            pages[source["id"]] = [(plain(page.get_text()), bold_text(page)) for page in doc]
    return pages


def bold_text(page: pymupdf.Page) -> str:
    spans = (s for b in page.get_text("dict")["blocks"] for line in b.get("lines", []) for s in line["spans"])
    return plain(" ".join(s["text"] for s in spans if s["flags"] & pymupdf.TEXT_FONT_BOLD))


def find(
    term: str, region: str | None, pages: dict, chapter: range = BONE_CHAPTER
) -> tuple[str, int, int] | None:
    """Primeira página com a melhor nota: título em negrito vale mais que citação de passagem."""
    pattern = re.compile(rf"\b{re.escape(plain(term))}\b")

    def score(number: int, text: str, bold: str) -> int:
        hits = len(pattern.findall(text))
        if not hits or (region is None and number not in chapter):
            return 0
        describes_muscle = region is not None and "origem" in text and "insercao" in text
        return hits + 3 * len(pattern.findall(bold)) + 4 * describes_muscle

    for source in MUSCLE_SOURCES[region] if region else [GUIDE]:
        scores = [score(i, text, bold) for i, (text, bold) in enumerate(pages[source], start=1)]
        if best := max(scores):
            return source, scores.index(best) + 1, best
    # "osso hioide" não se confunde com músculo: pode ser citado fora do capítulo.
    if region is None and chapter is BONE_CHAPTER and plain(term).startswith("osso "):
        return find(term, region, pages, range(1, 10_000))
    return None


def main() -> None:
    pages = load_pages()
    result, missing = [], []
    for line in (HERE / "termos-pt.tsv").read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        names, pattern, region = (line.split("\t") + [None])[:3]
        label, *variants = names.split("|")
        label = re.sub(r" \((osso|músculo)\)$", "", label)
        hit = next(filter(None, (find(v, region, pages) for v in variants or [label])), None)
        if hit is None:
            missing.append(label)
            continue
        result.append({"pt": label, "match": pattern, "region": region, "source": hit[0], "page": hit[1]})
        print(f"{label:32} {hit[0]:26} p. {hit[1]:<4} ({hit[2]})")
    out = json.dumps(result, ensure_ascii=False, indent=1)
    (HERE / "termos-localizados.json").write_text(out + "\n", encoding="utf-8", newline="\n")
    print(f"\n{len(result)} termos com página. Sem ocorrência: {', '.join(missing) or 'nenhum'}")


if __name__ == "__main__":
    main()
