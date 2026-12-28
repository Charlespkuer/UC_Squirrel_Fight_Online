"""Build the hand-drawn SVGs with Node and compact HD transform timelines."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "reference/HD-version/松鼠大战HD版方案/01_幻兽ID33-39"
OUT = ROOT / "images/ssfight/hd-pets"


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def animation(folder, n):
    parts = {int(p["label"]): p["rect"][2:] + p["reg"] for p in load(folder / "03_分片/parts_manifest.json")}
    frames = []
    for frame in load(folder / "04_帧表/attack_effect.frames.json")["frames"]:
        row = []
        for v in frame:
            label = int(v["label"])
            if label == 75 or v["alpha"] <= 0:
                continue
            assert label in parts
            row.extend([label, round(v["alpha"]*1000)] +
                       [round(v[k]*1000) for k in "abcd"] + [round(v[k]*10) for k in ("tx","ty")])
        frames.append(row)
    payload = dict(parts=parts, frames=frames)
    if n == 34:
        pose = load(folder / "04_帧表/idle_pose.frames.json")["frames"][0]
        payload["idle"] = [[int(p["label"]), *[p[k] for k in ("a", "b", "c", "d", "tx", "ty")]]
                           for p in pose if int(p["label"]) != 75]
    (OUT / f"{n}.json").write_text(json.dumps(payload, separators=(",",":")), encoding="ascii")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for n in (33, 34, 35, 37, 38, 39):
        animation(next(SRC.glob(f"ID{n}_*")), n)
    subprocess.run(["node", str(ROOT / "tools/draw-hd-pets.cjs")], check=True)
