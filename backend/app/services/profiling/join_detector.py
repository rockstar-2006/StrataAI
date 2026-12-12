from typing import Any

from app.models.schemas.dataset_schema import JoinSuggestion


def detect_join_keys(schema_cards: list[dict[str, Any]]) -> list[JoinSuggestion]:
    """Detect candidate join keys across multiple uploaded tables."""
    if len(schema_cards) < 2:
        return []

    suggestions: list[JoinSuggestion] = []
    for i in range(len(schema_cards)):
        for j in range(i + 1, len(schema_cards)):
            t1 = schema_cards[i]
            t2 = schema_cards[j]
            cols1 = {c["name"]: c for c in t1.get("columns", [])}
            cols2 = {c["name"]: c for c in t2.get("columns", [])}

            for col_name, c1 in cols1.items():
                if col_name in cols2:
                    c2 = cols2[col_name]
                    is_id_like = col_name.endswith("_id") or col_name == "id" or "key" in col_name or "code" in col_name
                    confidence = 0.92 if is_id_like else 0.65
                    if c1.get("type") == c2.get("type"):
                        confidence = min(0.98, confidence + 0.05)
                    suggestions.append(
                        JoinSuggestion(
                            left_table=t1["table_name"],
                            left_column=col_name,
                            right_table=t2["table_name"],
                            right_column=col_name,
                            confidence=round(confidence, 2),
                        )
                    )

    return sorted(suggestions, key=lambda s: s.confidence, reverse=True)
