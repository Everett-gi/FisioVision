"""
Gera a bateria que prova que o agendador do FisioVision dá o mesmo resultado que a implementação
de referência do FSRS (py-fsrs, do grupo Open Spaced Repetition).

Rodar da raiz do repositório:

    uv run --no-project --with fsrs==6.3.4 python tools/fsrs/gerar_vetores.py

Grava backend/src/test/resources/fsrs/vetores.json. O teste `FsrsReferenceTest` lê esse arquivo;
o CI não precisa de Python. Trocar a versão da referência é trocar o número acima e gerar de novo.
"""

from __future__ import annotations

import json
import random
from datetime import datetime, timedelta, timezone
from importlib.metadata import version
from pathlib import Path

import fsrs.scheduler as reference
from fsrs import Card, Rating, Scheduler

OUT = Path(__file__).resolve().parents[2] / "backend/src/test/resources/fsrs/vetores.json"

# Parâmetros fora do padrão, dentro dos limites da referência. A dificuldade inicial de "Fácil" sai
# abaixo de 1, o que testa a reversão à média sem corte (detalhe em que outras portas erram).
CUSTOM = list(reference.DEFAULT_PARAMETERS)
CUSTOM[4], CUSTOM[5], CUSTOM[7], CUSTOM[20] = 2.0, 1.2, 0.05, 0.5

CONFIGS = {
    "padrao": dict(),
    "passos-longos": dict(
        learning_steps=(timedelta(minutes=1), timedelta(minutes=5), timedelta(minutes=15)),
        relearning_steps=(timedelta(minutes=5), timedelta(minutes=20)),
        desired_retention=0.85,
        maximum_interval=365,
    ),
    "um-passo": dict(
        learning_steps=(timedelta(minutes=10),),
        relearning_steps=(timedelta(minutes=10),),
        desired_retention=0.95,
    ),
    "sem-passos": dict(learning_steps=(), relearning_steps=(), maximum_interval=100),
    "parametros-proprios": dict(parameters=CUSTOM, desired_retention=0.8),
}

RATINGS = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy]
WEIGHTS = [0.15, 0.15, 0.55, 0.15]


def iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{moment.microsecond // 1000:03d}Z"


def millis(moment: datetime) -> datetime:
    return moment.replace(microsecond=(moment.microsecond // 1000) * 1000)


def config_json(scheduler: Scheduler) -> dict:
    data = scheduler.to_dict()
    data["enable_fuzzing"] = False
    return data


def next_moment(rng: random.Random, card: Card, now: datetime) -> datetime:
    """Às vezes antes da data, às vezes na data, às vezes bem depois; às vezes no mesmo dia."""
    gap = card.due - now
    roll = rng.random()
    if roll < 0.15:
        moment = now + gap * rng.uniform(0.0, 0.9)
    elif roll < 0.55:
        moment = card.due + timedelta(seconds=rng.uniform(0, 3600))
    elif roll < 0.85:
        moment = card.due + gap * rng.uniform(0.0, 2.0)
    else:
        moment = card.due + timedelta(days=rng.uniform(0, 60))
    return millis(max(moment, now))


def sequences(name: str, options: dict, rng: random.Random) -> list[dict]:
    scheduler = Scheduler(enable_fuzzing=False, **options)
    out = []
    for index in range(60):
        start = millis(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=rng.uniform(0, 86400 * 30)))
        card = Card(card_id=index + 1, due=start)
        now = start
        steps = []
        for _ in range(rng.randint(8, 25)):
            now = next_moment(rng, card, now)
            rating = rng.choices(RATINGS, WEIGHTS)[0]
            card, _ = scheduler.review_card(card, rating, now)
            steps.append(
                {
                    "rating": int(rating),
                    "at": iso(now),
                    "state": int(card.state),
                    "step": card.step,
                    "stability": card.stability,
                    "difficulty": card.difficulty,
                    "due": iso(card.due),
                    "retrievabilityAtDue": scheduler.get_card_retrievability(card, card.due),
                }
            )
        out.append({"config": name, "start": iso(start), "steps": steps})
    return out


def fuzz_cases() -> list[dict]:
    """A referência sorteia com random(); aqui o sorteio é trocado por valores fixos para comparar."""
    cases = []
    original = reference.random
    try:
        for maximum in (36500, 100):
            scheduler = Scheduler(maximum_interval=maximum)
            for days in list(range(1, 120)) + [150, 200, 365, 500, 1000, 5000, 36500]:
                if days > maximum:
                    continue
                for draw in (0.0, 0.2, 0.5, 0.8, 0.999999):
                    reference.random = lambda draw=draw: draw
                    fuzzed = scheduler._get_fuzzed_interval(interval=timedelta(days=days))
                    cases.append({"maximumInterval": maximum, "days": days, "draw": draw, "fuzzed": fuzzed.days})
    finally:
        reference.random = original
    return cases


def main() -> None:
    rng = random.Random(20261215)
    configs = {name: config_json(Scheduler(enable_fuzzing=False, **options)) for name, options in CONFIGS.items()}
    battery = {
        "reference": f"py-fsrs {version('fsrs')}",
        "configs": configs,
        "sequences": [seq for name, options in CONFIGS.items() for seq in sequences(name, options, rng)],
        "fuzz": fuzz_cases(),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(battery, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    reviews = sum(len(seq["steps"]) for seq in battery["sequences"])
    print(f"{OUT}: {len(battery['sequences'])} sequências, {reviews} revisões, {len(battery['fuzz'])} casos de fuzz")


if __name__ == "__main__":
    main()
