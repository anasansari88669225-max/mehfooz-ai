import re
import unicodedata
from dataclasses import dataclass

from .schemas import Category

HAZARD_TERMS: dict[Category, dict[str, tuple[str, ...]]] = {
    "road": {
        "pothole": ("pothole", "pot hole", "gaddha", "gadha", "garha", "gadda", "khadda", "گڑھا", "گڑھے", "گڑھوں"),
        "road surface damage": ("broken asphalt", "road damage", "damaged road", "broken road", "tooti sarak", "sarak toot", "سڑک ٹوٹ", "ٹوٹی سڑک"),
        "road collapse": ("sinkhole", "caved in", "road collapsed", "sarak dhans", "سڑک دھنس"),
        "open manhole": ("open manhole", "missing manhole cover", "khula manhole", "کھلا مین ہول"),
        "traffic obstruction": ("lane blocked", "blocked lane", "road blocked", "traffic ruk", "راستہ بند", "سڑک بند"),
    },
    "fire": {
        "fire": ("active fire", "fire", "flame", "aag", "آگ", "شعلے"),
        "smoke": ("smoke", "dhua", "dhuan", "دھواں"),
    },
    "electrical": {
        "exposed wiring": ("live wire", "exposed wire", "power line", "electric wire", "bijli ka taar", "bijli ki taar", "برقی تار", "بجلی کا تار"),
        "electrical sparks": ("sparks", "sparking", "chingaari", "چنگاری"),
    },
    "flooding": {
        "street flooding": ("flood", "flooded", "flooding", "standing water", "waterlogging", "pani jama", "سیلاب", "پانی جمع"),
        "drain overflow": ("drain overflow", "blocked drain", "sewer overflow", "naala band", "نالہ بند", "گٹر"),
    },
    "medical": {
        "injury": ("injured person", "person injured", "medical", "zakhmi shakhs", "زخمی شخص"),
    },
    "public_safety": {
        "streetlight outage": ("street light out", "broken streetlight", "streetlights out", "street light band", "اسٹریٹ لائٹ بند"),
        "fallen tree": ("fallen tree", "tree fell", "gira darakht", "درخت گر"),
        "structural hazard": ("unstable wall", "falling debris", "collapsed wall", "girti deewar", "دیوار گر"),
    },
}
SAFETY_CUES = {
    "major traffic obstruction": ("all lanes blocked", "road completely blocked", "road collapsed", "sarak dhans"),
    "reported crash": ("bike crashed", "motorcycle crashed", "cars have crashed", "accident hua", "حادثہ ہو"),
    "sparking electrical equipment": ("sparking", "sparks", "چنگاری"),
    "rapidly rising water": ("rapidly rising water", "rising fast", "pani tezi se barh", "پانی تیزی سے"),
    "people reportedly trapped": ("people are trapped", "person is trapped", "log phans", "لوگ پھنس"),
}
STOP_WORDS = set(
    "a an and are as at be by for from has have in is it its my near of on one our "
    "so that the this to was were which with you there here iski ki ka ke mein main "
    "aur us hai hain yeh ye woh par pe py ko se bohat bahut ek aik nazdeek near "
    "report reported hazard footage road street public safety spot corner side area "
    "یہ وہ ایک میں پر ہے ہیں اور کی کا کے کو سے قریب".split()
)
ROMAN_URDU_WORDS = set(
    "aag aur bohat chingaari dhua ek gaddha gadda gadha garha hai hain hua ka ke khadda "
    "khula ki log mein nazdeek pani phans rahi raha rha ruk sarak tezi toot tooti yahan zakhmi".split()
)
URDU = re.compile(r"[\u0600-\u06FF\u0750-\u077F]")
WORD = re.compile(r"[^\W_]+", re.UNICODE)


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold()
    text = "".join(char for char in text if unicodedata.category(char) != "Mn" and char != "\u0640")
    return " ".join(WORD.findall(text))


def has_phrase(normalized: str, phrase: str) -> bool:
    return f" {normalize(phrase)} " in f" {normalized} "


def text_terms(text: str) -> set[str]:
    return {word for word in normalize(text).split() if len(word) > 2 and word not in STOP_WORDS}


def detect_language(text: str) -> str:
    if not text:
        return "unknown"
    words = normalize(text).split()
    roman_count = sum(word in ROMAN_URDU_WORDS for word in words)
    ascii_count = sum(word.isascii() and word.isalpha() for word in words)
    if URDU.search(text):
        return "mixed" if ascii_count >= 3 else "urdu"
    if roman_count >= 2 or (roman_count and len(words) <= 3):
        return "roman_urdu"
    return "english" if ascii_count else "unknown"


@dataclass(frozen=True)
class Hazard:
    category: Category
    concepts: tuple[str, ...]


def classify(text: str) -> Hazard:
    normalized = normalize(text)
    matches = [
        Hazard(category, tuple(
            kind for kind, phrases in rules.items() if any(has_phrase(normalized, phrase) for phrase in phrases)
        ))
        for category, rules in HAZARD_TERMS.items()
    ]
    matches.sort(key=lambda hazard: len(hazard.concepts), reverse=True)
    return matches[0] if matches[0].concepts else Hazard("other", ())
