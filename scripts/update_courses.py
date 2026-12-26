#!/usr/bin/env python3
"""Обновляет assets/courses.json данными из API Stepik.

Скрипт берёт только опубликованные курсы преподавателя, сохраняет ручные
названия, описания, уровни, категории и обложки из course_overrides.json,
а для новых курсов сам собирает карточку по данным Stepik.
"""

from __future__ import annotations

import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OVERRIDES_FILE = ROOT / "scripts" / "course_overrides.json"
OUTPUT_FILE = ROOT / "assets" / "courses.json"
TEACHER_ID = 375198812
API = "https://stepik.org/api"

# ID тегов Stepik, по которым определяем категории новых курсов.
PYTHON_TAGS = {3, 31, 34, 398}  # Python, Django, Flask, FastAPI
WEB_TAGS = {24, 25, 31, 34, 61, 62, 63, 398}
CS_TAGS = {52, 53, 54, 98, 99, 126, 132, 134, 136, 306}
AI_TAGS = {91, 96, 396}

CATEGORY_ORDER = ["python", "web", "cs", "ai"]
DIFFICULTY_LEVELS = {
    "easy": "Начальный",
    "normal": "Средний",
    "hard": "Продвинутый",
}

PYTHON_RE = re.compile(
    r"python|питон|flask|django|fastapi|pandas|numpy|pytest", re.IGNORECASE
)
WEB_RE = re.compile(
    r"html|css|javascript|typescript|react|vue|angular|frontend|backend|"
    r"фронтенд|бэкенд|веб|web|сайт",
    re.IGNORECASE,
)
CS_RE = re.compile(
    r"алгоритм|структур[а-я]*\s+данных|computer\s+science|информатик|"
    r"архитектур|математик|дискретн|граф|баз[а-я]*\s+данных|sql|"
    r"операционн|компьютерн|linux",
    re.IGNORECASE,
)
AI_RE = re.compile(
    r"нейросет|искусственн[а-я]*\s+интеллект|машинн[а-я]*\s+обучен|"
    r"data\s+science|машинное\s+зрение|аналитик[а-я]*\s+данных|"
    r"(?<![а-яa-z])(ии|ai|ml)(?![а-яa-z])",
    re.IGNORECASE,
)


def fetch_json(url: str, attempts: int = 3) -> dict:
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "levinadev-site/1.0",
        },
    )
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            if attempt == attempts - 1:
                raise
            print(f"Повтор запроса {url}: {error}", file=sys.stderr)
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("Не удалось получить данные")


def fetch_courses() -> list[dict]:
    courses: list[dict] = []
    page = 1
    while True:
        url = f"{API}/courses?{urllib.parse.urlencode({'teacher': TEACHER_ID, 'page': page})}"
        data = fetch_json(url)
        courses.extend(data.get("courses", []))
        meta = data.get("meta", {})
        if not meta.get("has_next"):
            break
        page += 1
        if page > 100:
            break
    return [
        course
        for course in courses
        if course.get("is_public")
        and not course.get("is_archived")
        and not course.get("is_variant")
    ]


def fetch_tags(tag_ids: list[int]) -> dict[int, str]:
    titles: dict[int, str] = {}
    for start in range(0, len(tag_ids), 80):
        chunk = tag_ids[start : start + 80]
        query = urllib.parse.urlencode([("ids[]", tag_id) for tag_id in chunk])
        try:
            data = fetch_json(f"{API}/tags?{query}")
        except Exception as error:
            print(f"Не удалось получить названия тегов: {error}", file=sys.stderr)
            continue
        for tag in data.get("tags", []):
            titles[int(tag["id"])] = str(tag.get("title", ""))
    return titles


def clean_text(value: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", value or ""))
    return re.sub(r"\s+", " ", text).strip()


def make_description(summary: str, limit: int = 140) -> str:
    text = clean_text(summary)
    if not text:
        return "Описание и программа курса на Stepik."
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:-")
    return f"{cut}..."


def auto_categories(course: dict, tag_titles: dict[int, str]) -> list[str]:
    tag_ids = {int(tag_id) for tag_id in course.get("tags") or []}
    found: set[str] = set()

    if tag_ids & PYTHON_TAGS:
        found.add("python")
    if tag_ids & WEB_TAGS:
        found.add("web")
    if tag_ids & CS_TAGS:
        found.add("cs")
    if tag_ids & AI_TAGS:
        found.add("ai")

    text = " ".join(
        [
            str(course.get("title") or ""),
            clean_text(str(course.get("summary") or "")),
            " ".join(tag_titles.get(tag_id, "") for tag_id in tag_ids),
        ]
    )
    if PYTHON_RE.search(text):
        found.add("python")
    if WEB_RE.search(text):
        found.add("web")
    if CS_RE.search(text):
        found.add("cs")
    if AI_RE.search(text):
        found.add("ai")

    categories = [category for category in CATEGORY_ORDER if category in found]
    return categories or ["other"]


MONTHS_GENITIVE = (
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря",
)
MOSCOW_TZ = timezone(timedelta(hours=3))


def parse_price(raw_price: object) -> int | None:
    if raw_price is None or raw_price == "":
        return None
    try:
        return int(Decimal(str(raw_price)).quantize(Decimal("1")))
    except (InvalidOperation, ValueError):
        return None


def format_rubles(amount: int) -> str:
    return f"{amount:,}".replace(",", " ") + " ₽"


def parse_promo_end(course: dict) -> datetime | None:
    raw = course.get("default_promo_code_expire_date")
    if not raw:
        return None
    try:
        value = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value


def format_price(course: dict) -> dict:
    if not course.get("is_paid"):
        return {
            "free": True,
            "priceLabel": "Бесплатно",
            "buttonLabel": "Начать бесплатно",
        }

    base_amount = parse_price(course.get("price"))
    if base_amount is None:
        return {
            "free": False,
            "priceLabel": "Платно",
            "buttonLabel": "На Stepik",
        }

    result = {
        "free": False,
        "priceLabel": format_rubles(base_amount),
        "buttonLabel": "Купить",
    }

    promo_amount = parse_price(course.get("default_promo_code_price"))
    promo_end = parse_promo_end(course)
    now = datetime.now(timezone.utc)
    if (
        promo_amount is not None
        and promo_amount < base_amount
        and promo_end is not None
        and promo_end > now
    ):
        local_end = promo_end.astimezone(MOSCOW_TZ)
        result.update(
            {
                "priceLabel": format_rubles(promo_amount),
                "oldPriceLabel": format_rubles(base_amount),
                "promoEndsAt": promo_end.astimezone(timezone.utc)
                .isoformat()
                .replace("+00:00", "Z"),
                "promoUntilLabel": (
                    f"до {local_end.day} "
                    f"{MONTHS_GENITIVE[local_end.month - 1]} {local_end.year}"
                ),
            }
        )
    return result


def build_course(
    course: dict,
    override: dict,
    tag_titles: dict[int, str],
) -> dict:
    course_id = int(course["id"])
    price = format_price(course)
    title = str(override.get("title") or course.get("title") or f"Курс {course_id}").strip()
    cover = override.get("cover") or course.get("cover") or "assets/favicon.png"
    categories = override.get("categories") or auto_categories(course, tag_titles)
    level = (
        override.get("level")
        or DIFFICULTY_LEVELS.get(str(course.get("difficulty") or ""))
        or "Для всех"
    )
    description = override.get("description") or make_description(
        str(course.get("summary") or "")
    )

    item = {
        "id": course_id,
        "title": title,
        "description": description,
        "level": level,
        "categories": categories,
        "free": price["free"],
        "priceLabel": price["priceLabel"],
        "buttonLabel": price["buttonLabel"],
        "cover": cover,
        "url": f"https://stepik.org/a/{course_id}",
    }
    for key in ("oldPriceLabel", "promoEndsAt", "promoUntilLabel"):
        if key in price:
            item[key] = price[key]
    return item


def main() -> int:
    overrides = json.loads(OVERRIDES_FILE.read_text(encoding="utf-8"))
    manual_courses = overrides.get("courses", {})
    manual_order = [int(course_id) for course_id in overrides.get("order", [])]
    order_index = {course_id: index for index, course_id in enumerate(manual_order)}

    stepik_courses = fetch_courses()
    tag_ids = sorted(
        {
            int(tag_id)
            for course in stepik_courses
            for tag_id in (course.get("tags") or [])
        }
    )
    tag_titles = fetch_tags(tag_ids)

    items: list[dict] = []
    for course in stepik_courses:
        course_id = int(course["id"])
        override = manual_courses.get(str(course_id), {})
        items.append(build_course(course, override, tag_titles))

    # Новые курсы показываем сверху (сначала самые свежие), затем уже
    # существующие курсы в привычном порядке.
    new_courses = sorted(
        (item for item in items if item["id"] not in order_index),
        key=lambda item: item["id"],
        reverse=True,
    )
    old_courses = sorted(
        (item for item in items if item["id"] in order_index),
        key=lambda item: order_index[item["id"]],
    )
    ordered = new_courses + old_courses

    payload = {"courses": ordered}
    OUTPUT_FILE.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Курсов в каталоге: {len(ordered)}")
    missing_overrides = [
        item["id"] for item in new_courses
    ]
    if missing_overrides:
        print(
            "Новые курсы без ручных настроек: "
            + ", ".join(str(course_id) for course_id in missing_overrides)
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
