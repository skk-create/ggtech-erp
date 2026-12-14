#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# 
# Created by: Christian Rwynn
# Date: 19-11-2025
"""
Automatische evaluator voor Opdracht 2: Overfitting & Underfitting

Zet dataset_sportschool_training.csv naast dit script.
Vul rule1, rule2 en rule3 in met jouw eigen regels.
Training: python evaluate_regels_sportschool.py
Na uitgifte van de testset: zet dataset_sportschool_test.csv naast dit
script en voer python evaluate_regels_sportschool.py --test uit.
"""

import csv
from argparse import ArgumentParser
from pathlib import Path
from typing import List, Dict, Callable, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
TRAIN_FILE = SCRIPT_DIR / "dataset_sportschool_training.csv"
TEST_FILE = SCRIPT_DIR / "dataset_sportschool_test.csv"


# ------------------------------
# 1. Dataset inladen
# ------------------------------

def load_dataset(path: Path) -> List[Dict[str, object]]:
    """
    Laadt een CSV-bestand en geeft een lijst van rijen terug.
    Elke rij is een dict.
    """
    rows: List[Dict[str, object]] = []
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            # Eventueel typeconversies
            # We zetten leeftijd en dagen_per_week om naar int
            row["Leeftijd"] = int(row["Leeftijd"])
            row["Dagen_per_week"] = int(row["Dagen_per_week"])
            # De rest laten we als string
            rows.append(row)
    return rows


# ------------------------------
# 2. Regels van de student
# ------------------------------
# Vul deze drie functies zelf in.
# Input: row (dict) met o.a.
#  - row["Leeftijd"] (int)
#  - row["Dagen_per_week"] (int)
#  - row["Vriend_gaat_ook"] ("Ja"/"Nee")
#  - row["Weer"] ("Goed"/"Slecht")
# Output: "Ja" of "Nee"


def rule1(row: Dict[str, object]) -> str:
    """
    Regel 1 – Underfitting (te simpel)
    Gebruik slechts 1 factor.
    
    Deze regel moet expres te simpel zijn. Het doel is dat hij veel fouten maakt
    of belangrijke factoren mist.
    
    VOORBEELDEN (kies er zelf één of bedenk je eigen):
    - Als leeftijd < 25 -> "Ja" (te simpel, mist veel gevallen)
    - Als dagen_per_week == 5 -> "Ja" (te simpel, alleen voor extreme gevallen)
    - Als weer == "Goed" -> "Ja" (te simpel, negeert andere belangrijke factoren)
    
    Let op: Sommige simpele regels werken verrassend goed op deze dataset.
    Kies een regel die NIET goed past, zodat je ziet wat underfitting betekent.
    """
    raise NotImplementedError("Vul hier je simpele regel (underfitting) in. Gebruik slechts 1 factor.")


def rule2(row: Dict[str, object]) -> str:
    """
    Regel 2 – Normale regel (goede generalisatie)
    Gebruik 2 factoren die logisch lijken.

    Let op: soms kan een relatief simpele, logische regel toevallig ook 100% score halen op trainingsdata. Dat betekent niet automatisch dat hij overfit – het gaat om gedrag op nieuwe data.
    
    Deze regel moet logisch en compact zijn, niet te specifiek.
    Het doel is dat hij het hoofdpatroon vangt zonder te veel details te leren.
    
    VOORBEELD (pas dit gerust aan):
    - Als (dagen_per_week >= 3) EN (vriend_gaat_ook == "Ja") -> "Ja"
    - Anders -> "Nee"
    
    Bedenk zelf een logische combinatie van factoren die goed zou moeten werken.
    """
    raise NotImplementedError("Vul hier je normale regel (goede generalisatie) in. Gebruik 2 factoren.")


def rule3(row: Dict[str, object]) -> str:
    """
    Regel 3 – Overfitting (te complex)
    Gebruik alle vier kenmerken. Voorspel "Ja" als de combinatie van
    waarden exact overeenkomt met een positieve trainingsrij.
    Voorspel in alle andere gevallen "Nee".
    """
    raise NotImplementedError("Vul hier je complexe regel (overfitting) in. Doel: 15/15 op trainingsdata.")


# ------------------------------
# 3. Evaluatie-logica
# ------------------------------

def evaluate_rule(
    name: str,
    rule_fn: Callable[[Dict[str, object]], str],
    data: List[Dict[str, object]]
) -> Tuple[int, int, List[Dict[str, object]]]:
    """
    Evalueert een gegeven regel op een dataset.
    Retourneert:
    - aantal_correct
    - totaal
    - lijst met fouten (elke fout is een dict met o.a. 'Persoon', 'true', 'pred')
    """
    correct = 0
    total = 0
    mistakes: List[Dict[str, object]] = []

    for row in data:
        true_label = row["Gaat_naar_sportschool"]
        features = {
            key: value for key, value in row.items()
            if key not in ("Persoon", "Gaat_naar_sportschool")
        }
        pred_label = rule_fn(features)
        if pred_label not in ("Ja", "Nee"):
            raise ValueError(f"{name}: geef 'Ja' of 'Nee' terug voor persoon {row['Persoon']}.")

        total += 1
        if pred_label == true_label:
            correct += 1
        else:
            mistakes.append({
                "Persoon": row["Persoon"],
                "true": true_label,
                "pred": pred_label,
                "Leeftijd": row["Leeftijd"],
                "Dagen_per_week": row["Dagen_per_week"],
                "Vriend_gaat_ook": row["Vriend_gaat_ook"],
                "Weer": row["Weer"],
            })

    return correct, total, mistakes

def print_results(
    rule_name: str,
    dataset_name: str,
    correct: int,
    total: int,
    mistakes: List[Dict[str, object]],
    show_mistakes: bool = True
) -> None:
    """
    Print een overzichtelijk resultaat in de console.
    """
    accuracy = correct / total * 100 if total > 0 else 0.0
    print(f"=== {rule_name} op {dataset_name} ===")
    print(f"Correct: {correct}/{total} ({accuracy:.1f}%)")

    if show_mistakes and mistakes:
        print("Fouten:")
        for m in mistakes:
            print(
                f"  Persoon {m['Persoon']}: true={m['true']}, "
                f"pred={m['pred']} "
                f"(Leeftijd={m['Leeftijd']}, Dagen_per_week={m['Dagen_per_week']}, "
                f"Vriend_gaat_ook={m['Vriend_gaat_ook']}, Weer={m['Weer']})"
            )
    elif show_mistakes:
        print("Geen fouten")
    print()


# ------------------------------
# 4. Main
# ------------------------------

def main() -> None:
    parser = ArgumentParser(description="Bereken de scores voor Opdracht 2.")
    parser.add_argument("--test", action="store_true", help="Scoor ook op de uitgedeelde testset.")
    args = parser.parse_args()
    rules = [
        ("Regel 1", rule1),
        ("Regel 2", rule2),
        ("Regel 3", rule3),
    ]
    datasets = [("TRAININGSDATA", TRAIN_FILE)]
    if args.test:
        datasets.append(("TESTDATA", TEST_FILE))

    try:
        for dataset_name, path in datasets:
            data = load_dataset(path)
            for rule_name, rule_fn in rules:
                correct, total, mistakes = evaluate_rule(rule_name, rule_fn, data)
                print_results(rule_name, dataset_name, correct, total, mistakes)
    except FileNotFoundError as error:
        parser.exit(1, f"Zet {Path(error.filename).name} naast dit script.\n")
    except (NotImplementedError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()

