#!/usr/bin/env python3
"""Extract the 151-question bank from the course DOCX into data/bank.json.

Requires: python-docx (only needed when regenerating from the source Word file).
The committed data/bank.json is the canonical machine-readable copy used by the site.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

from docx import Document

MODULE_RE = re.compile(r"^(0[1-7])\s{2,}(.+?)\s*$")
QUESTION_RE = re.compile(r"^(\d{2})\s+【(单选题|多选题|判断题)】\s*(.*)$")
OPTION_RE = re.compile(r"^([A-E])\.\s*(.+)$")
ANSWER_RE = re.compile(r"^标准答案\s+(.+?)(?:\s+｜\s+(.+))?$")
EXPLANATION_RE = re.compile(r"^解析\s+(.+)$")
FOCUS_RE = re.compile(r"^本模块抓手：\s*(.+)$")
TYPE_MAP = {"单选题": "single", "多选题": "multiple", "判断题": "judge"}
EXPECTED_COUNTS = {"single": 60, "multiple": 48, "judge": 43}
JUDGE_OPTIONS = [{"key": "对", "text": "说法正确"}, {"key": "错", "text": "说法错误"}]


def load_quick_key(doc) -> dict[str, list[str]]:
    """Read the answer-key table at the end of the Word document."""
    for table in doc.tables:
        if not table.rows:
            continue
        header = [cell.text.strip() for cell in table.rows[0].cells]
        if header[:2] != ["模块", "题号 · 标准答案"]:
            continue
        result: dict[str, list[str]] = {}
        for row in table.rows[1:]:
            cells = [cell.text.strip() for cell in row.cells]
            match = re.match(r"^(0[1-7])\b", cells[0])
            if not match:
                continue
            result[match.group(1)] = re.findall(r"(\d+)\.([A-E]+|对|错)", cells[1])
        return result
    raise ValueError("未找到答案速查表")


def extract(source: Path) -> dict:
    doc = Document(source)
    quick_key = load_quick_key(doc)
    questions: list[dict] = []
    module_titles: dict[str, str] = {}
    module_focus: dict[str, str] = {}
    module_order: list[str] = []
    errors: list[str] = []
    current_module: str | None = None
    current: dict | None = None
    in_bank = False

    def finish_question() -> None:
        nonlocal current
        if current is None:
            return
        if not current.get("stem"):
            errors.append(f"{current.get('id', '?')}: 缺少题干")
        if not current.get("answer"):
            errors.append(f"{current.get('id', '?')}: 缺少标准答案")
        if not current.get("explanation"):
            errors.append(f"{current.get('id', '?')}: 缺少解析")
        if current["type"] == "judge":
            current["options"] = [dict(option) for option in JUDGE_OPTIONS]
        else:
            keys = [option["key"] for option in current.get("options", [])]
            if len(keys) < 4 or len(keys) != len(set(keys)):
                errors.append(f"{current.get('id', '?')}: 选项数量或字母异常 {keys}")
            invalid = [key for key in current.get("answer", []) if key not in keys]
            if invalid:
                errors.append(f"{current.get('id', '?')}: 答案 {invalid} 不在选项中")
            joined = "；".join(
                option["text"] for option in current.get("options", [])
                if option["key"] in current.get("answer", [])
            )
            expected_text = current.pop("_answerText", None)
            if expected_text and joined != expected_text:
                errors.append(
                    f"{current.get('id', '?')}: 答案文字与选项不一致\n"
                    f"    答案栏: {expected_text}\n    选项拼接: {joined}"
                )
            if current["type"] == "single" and len(current.get("answer", [])) != 1:
                errors.append(f"{current.get('id', '?')}: 单选题答案不是一项")
        current.pop("_answerText", None)
        questions.append(current)
        current = None

    for para in doc.paragraphs:
        text = para.text.strip()
        style = para.style.name if para.style else ""
        if not text:
            continue
        if style == "Heading 1":
            match = MODULE_RE.match(text)
            if match:
                finish_question()
                in_bank = True
                current_module = match.group(1)
                if current_module not in module_titles:
                    module_order.append(current_module)
                module_titles[current_module] = match.group(2).strip()
            else:
                finish_question()
                if text == "答案速查表":
                    in_bank = False
                continue
        if not in_bank or current_module is None:
            continue

        focus = FOCUS_RE.match(text)
        if focus:
            module_focus[current_module] = focus.group(1).strip()
            continue

        q_match = QUESTION_RE.match(text)
        if q_match:
            finish_question()
            number = int(q_match.group(1))
            current = {
                "id": f"{current_module}-{q_match.group(1)}",
                "module": current_module,
                "number": number,
                "type": TYPE_MAP[q_match.group(2)],
                "stem": q_match.group(3).strip(),
                "options": [],
                "answer": [],
                "explanation": "",
            }
            continue
        if current is None:
            continue
        option_match = OPTION_RE.match(text)
        if option_match:
            current["options"].append(
                {"key": option_match.group(1), "text": option_match.group(2).strip()}
            )
            continue
        answer_match = ANSWER_RE.match(text)
        if answer_match:
            token = answer_match.group(1).strip()
            if current["type"] == "judge":
                if token not in {"对", "错"}:
                    errors.append(f"{current['id']}: 判断题答案异常 {token!r}")
                current["answer"] = [token]
            else:
                if not re.fullmatch(r"[A-E]+", token):
                    errors.append(f"{current['id']}: 选择题答案异常 {token!r}")
                current["answer"] = list(token)
                current["_answerText"] = (answer_match.group(2) or "").strip()
            continue
        explanation_match = EXPLANATION_RE.match(text)
        if explanation_match:
            current["explanation"] = explanation_match.group(1).strip()
            continue

    finish_question()

    # Cross-check against the quick answer table.
    key_errors: list[str] = []
    for module in module_order:
        module_questions = [q for q in questions if q["module"] == module]
        expected = quick_key.get(module, [])
        if len(expected) != len(module_questions):
            key_errors.append(
                f"模块 {module}: 正文 {len(module_questions)} 题，速查表 {len(expected)} 题"
            )
            continue
        for question, (number, token) in zip(module_questions, expected):
            if str(question["number"]) != number:
                key_errors.append(
                    f"模块 {module}: 题号顺序不一致 {question['number']} vs {number}"
                )
            expected_answer = [token] if question["type"] == "judge" else list(token)
            if question["answer"] != expected_answer:
                key_errors.append(
                    f"{question['id']}: 正文答案 {''.join(question['answer'])}，"
                    f"速查表答案 {token}"
                )
    errors.extend(key_errors)

    counts = Counter(question["type"] for question in questions)
    for qtype, expected in EXPECTED_COUNTS.items():
        if counts[qtype] != expected:
            errors.append(f"题型 {qtype} 数量 {counts[qtype]}，期望 {expected}")
    if len(questions) != 151:
        errors.append(f"总题量 {len(questions)}，期望 151")

    saw_modules = set(module_titles)
    for module in module_order:
        quick_number = {q["module"] for q in questions}
        if module not in quick_number:
            errors.append(f"模块 {module} 没有题目")

    if errors:
        print("题库提取校验失败：", file=sys.stderr)
        for error in errors:
            print(f" - {error}", file=sys.stderr)
        raise SystemExit(1)

    return {
        "meta": {
            "title": "X线成像技术及设备",
            "term": "2026—2027-1",
            "source": "超星学习通课程作业 1—7",
            "extractedFrom": source.name,
            "counts": {
                "single": counts["single"],
                "multiple": counts["multiple"],
                "judge": counts["judge"],
                "total": len(questions),
            },
            "modules": [
                {
                    "id": module,
                    "title": module_titles[module],
                    "focus": module_focus.get(module, ""),
                    "count": sum(1 for q in questions if q["module"] == module),
                }
                for module in module_order
            ],
        },
        "questions": questions,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source",
        nargs="?",
        default="X线成像技术及设备_完整题库.docx",
        help="path to the course question-bank DOCX",
    )
    parser.add_argument("--out", default="data/bank.json", help="output JSON path")
    args = parser.parse_args()
    bank = extract(Path(args.source))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps(bank, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    counts = bank["meta"]["counts"]
    print(
        f"已提取 {counts['total']} 题（单选 {counts['single']} / 多选 "
        f"{counts['multiple']} / 判断 {counts['judge']}），答案速查表核对通过。"
    )
    print(f"写入 {out}")


if __name__ == "__main__":
    main()
