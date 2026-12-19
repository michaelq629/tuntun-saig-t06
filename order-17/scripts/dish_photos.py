"""Generate the menu's dish photos with xAI grok-imagine-image.

Usage: XAI_KEY_FILE=/path/to/key python3 scripts/dish_photos.py [dish-id ...]
Writes public/dishes/<id>.webp (480×480) and points seed/menu.json at it with a content hash.
With no ids it fills only missing photos.
"""
import base64, hashlib, io, json, os, re, sys, urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "dishes"
SIZE = 480

STYLE = (
    "Professional food photography for a restaurant menu. Shot from a 45-degree angle, "
    "soft warm natural window light from the left, close-up with the dish centred and filling about 85% of the square frame, "
    "on a light oak wooden table, plain cream background softly out of focus. "
    "Tableware: simple matte off-white ceramic. Photorealistic, appetizing, sharp focus on the food. "
    "No text, no letters, no logos, no watermark, no hands, no people."
)

ZHAJIANG = (
    "Wuhan fish-roe zhajiang noodles: thick round springy yellow Chinese alkaline wheat noodles (not spaghetti) topped with a glossy reddish-brown "
    "stir-fried sauce of minced pork and tiny golden fish roe, sprinkled with chopped green scallion"
)

DISHES = {
    "set-solo": "A set meal for one person on a single light wooden tray: one small bowl of " + ZHAJIANG
        + ", one whole soy-braised brown egg on a small saucer, and one small bowl of clear seaweed and egg-drop soup. Exactly one pair of chopsticks resting on the tray.",
    "set-duo": "A set meal for two people on one large wooden tray seen slightly from above: two identical large bowls of " + ZHAJIANG
        + ", one plate of four golden deep-fried battered lotus-root sandwiches, and two small bowls of hot sweet rice-wine soup with egg ribbons. Two separate pairs of chopsticks, one pair laid in front of each noodle bowl, places set for two diners facing each other.",
    "yuzi-zhajiang": "One bowl of " + ZHAJIANG + ".",
    "double-yuzi": "One large bowl of " + ZHAJIANG + ", with a generous double heap of the fish-roe pork sauce piled high on top, clearly more sauce than noodles visible.",
    "beef-yuzi": "One bowl of " + ZHAJIANG + ", topped with a fan of thin slices of dark soy-braised beef shank laid on one side.",
    "reganmian-yuzi": "One bowl of Wuhan re gan mian hot-dry noodles: springy yellow alkaline noodles thickly coated and tossed in creamy tan-brown sesame paste so every strand is coated, a drizzle of sesame paste on top, chopped pickled green beans, diced pickled radish and chopped scallion, with one small spoonful of reddish fish-roe pork sauce in the centre. Dry noodles with no soup. Not spaghetti, no tomato.",
    "plain-zhajiang": "One bowl of vegetarian zhajiang noodles: yellow wheat noodles topped with a dark brown savoury sauce of diced firm tofu and diced shiitake mushrooms, with julienned cucumber and chopped scallion. No meat.",
    "add-yuzi": "Close-up of a small shallow saucer holding one spoonful of crumbly stir-fried minced pork sauce glistening with oil and studded with many tiny round golden-orange fish roe eggs, clearly visible roe beads, a little chopped scallion. Not tomato sauce, not smooth.",
    "add-noodle": "A small bowl holding a neat portion of plain cooked yellow alkaline wheat noodles, lightly glossy with oil, no sauce. Close-up.",
    "lu-egg": "Two Chinese soy-braised eggs (lu dan) with smooth, evenly glossy deep caramel-brown whites, one whole and one cut in half showing a firm yellow yolk, on a small plate with a little dark braising sauce. No cracks, no marbling.",
    "lotus-sandwich": "A plate of four Chinese deep-fried lotus-root sandwiches (zha ou jia): two round lotus-root slices with visible holes, minced pork filling between them, the whole sandwich dipped in batter and deep-fried so it is covered in a crunchy golden-brown crust, lotus holes faintly visible through the crust. One cut in half showing the pink pork filling.",
    "lu-lotus": "A small plate of cold soy-braised lotus-root slices: round slices with the characteristic holes, glossy amber-brown colour, lightly sprinkled with sesame seeds.",
    "shaomai": "Two Wuhan glutinous-rice shaomai in a small bamboo steamer: thin translucent wheat wrappers gathered into an open frilly flower top, the filling clearly visible as glossy soy-brown sticky glutinous rice grains mixed with diced shiitake mushroom and small bits of pork. Rice grains visible, not a meatball.",
    "cucumber": "A small plate of Chinese smashed cucumber salad: chunks of cracked green cucumber dressed with minced garlic, black vinegar, a little chili oil, and sesame seeds.",
    "egg-wine": "One bowl of hot Wuhan egg rice-wine soup (dan jiu): a pale milky sweet fermented glutinous-rice wine broth with soft white rice grains and fine yellow beaten-egg ribbons floating in it, light steam rising.",
    "seaweed-soup": "One bowl of light Chinese seaweed and egg-drop soup: clear golden broth with dark purple-green nori seaweed and soft yellow egg ribbons, a few chopped scallions on top.",
    "mung-bean": "A glass bowl of iced Chinese sweet mung-bean soup: cooked green mung beans in pale green liquid with a few ice cubes, condensation on the bowl.",
    "soy-milk": "A plain ceramic cup of fresh hot Chinese soy milk, smooth creamy off-white, a little steam, a small dish of whole yellow soybeans beside it.",
}


def key() -> str:
    path = os.environ.get("XAI_KEY_FILE")
    if not path:
        sys.exit("set XAI_KEY_FILE to the file holding the xAI key")
    return Path(path).read_text().strip()


def generate(prompt: str, token: str) -> bytes:
    body = json.dumps({"model": "grok-imagine-image", "prompt": prompt, "n": 1, "response_format": "b64_json", "aspect_ratio": "1:1"}).encode()
    req = urllib.request.Request("https://api.x.ai/v1/images/generations", data=body,
                                 headers={"authorization": f"Bearer {token}", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return base64.b64decode(json.load(r)["data"][0]["b64_json"])


def to_webp(raw: bytes, dest: Path) -> None:
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    side = min(img.size)
    left, top = (img.width - side) // 2, (img.height - side) // 2
    img = img.crop((left, top, left + side, top + side)).resize((SIZE, SIZE), Image.LANCZOS)
    img.save(dest, "WEBP", quality=78, method=6)


def link_in_seed(dish: str) -> None:
    seed = ROOT / "seed" / "menu.json"
    digest = hashlib.sha256((OUT / f"{dish}.webp").read_bytes()).hexdigest()[:8]
    text = re.sub(rf'"photo": "/dishes/{re.escape(dish)}\.webp(\?v=\w+)?"', f'"photo": "/dishes/{dish}.webp?v={digest}"', seed.read_text())
    seed.write_text(text)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    ids = sys.argv[1:] or [i for i in DISHES if not (OUT / f"{i}.webp").exists()]
    token = key()
    for dish in ids:
        dest = OUT / f"{dish}.webp"
        try:
            to_webp(generate(f"{DISHES[dish]} {STYLE}", token), dest)
            link_in_seed(dish)
            print(f"saved {dest.name} {dest.stat().st_size // 1024} KB", flush=True)
        except Exception as e:
            print(f"failed {dish}: {str(e)[:200]}", flush=True)


if __name__ == "__main__":
    main()
