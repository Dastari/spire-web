"""Writes data/skorpion.json: the numbers the game needs and the rig, the named
points where hands, fingers, case, flash and stock belong. Metres in the gun's
own space: x forward with the muzzle at 0, y up from the bore, z to the right.
Where each number comes from: research/skorpion.md."""
import json
import os

import numpy as np

import ammo
import poses
import skorpion as s
from shapes import turn

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
m = lambda *p: [round(float(v) / 1000, 5) for v in p]


def point(at, forward=(1, 0, 0), up=(0, 1, 0), node="frame", **more):
    return dict(at=m(*at), forward=[round(float(v), 4) for v in forward], up=[round(float(v), 4) for v in up], node=node, **more)


def rig():
    held = json.load(open(os.path.join(DATA, "grips.json")))
    hand = json.load(open(poses.OUT))
    swing = turn([0, 0, 1], s.STOCK_SWING)[:3, :3]
    o = np.array([*s.STOCK, 0])
    butt = np.array([-21.9, -44.2, 0])
    open_ = o + swing @ (butt - o)

    def finger(pose, f):
        q = held[pose]["fingers"][f]
        return dict(at=q.get("point", q["tip"]), out=q.get("normal", [0, 0, -1]), tip=q["tip"])

    def hold(pose, side):
        h = held[pose]
        return dict(hand=side, bone="hand_r" if side == "right" else "hand_l", matrix=hand[pose]["at"], palm=h["palm"], palm_faces=h["palm_faces"], thumb_side=h["thumb_side"],
                    fingers={f: dict(finger(pose, f), curl=hand[pose]["fingers"][f]) for f in ("thumb", "index", "middle", "ring", "pinky")})
    tip = np.array([s.REAR_SIGHT[0], 28.4, 0])
    return dict(
        nodes=dict(bolt=dict(parent="frame", slides=[-1, 0, 0], by=s.TRAVEL / 1000), spring=dict(parent="frame", squeezes_to=m(-248)[0], rest=m(-167.3)[0]),
                   trigger=dict(parent="frame", at=m(*s.TRIGGER, 0), axis=[0, 0, 1], degrees=-11), selector=dict(parent="frame", at=m(*s.SELECTOR, 0), axis=[0, 0, 1], degrees={"0": -8, "1": -62, "20": 42}),
                   stock=dict(parent="frame", at=m(*s.STOCK, 0), axis=[0, 0, 1], degrees=s.STOCK_SWING), **{"mag button": dict(parent="frame", slides=[0, 0, 1], by=0.0012), "bolt catch": dict(parent="frame", slides=[0, 1, 0], by=0.0012),
                   "rear sight": dict(parent="frame", at=m(*s.REAR_SIGHT, 0), axis=[0, 0, 1], degrees={"75": 0, "150": -90}), "mag": dict(parent="frame", slides=[0, -1, 0], by=0.14), "follower": dict(parent="mag")}),
        points=dict(muzzle=point((0, 0, 0)), breech=point((-115.2, 0, 0)), port=point((-150, 20.5, 0), (0, 1, 0), (-1, 0, 0), opens=m(42, 14)), case=point((-140, 6, 0), (0, 1, 0), (-1, 0, 0), node="bolt"),
                    magazine=point((ammo.REAR + 15.7, -36, 0), (0, -1, 0)), eye=point(tip - [330, 0, 0]), sight_rear=point(tip), sight_front=point((-70.6, 28.4, 0)),
                    knob_left=point((s.KNOB[0], s.KNOB[1], -21.6), (0, 0, -1), node="bolt"), knob_right=point((s.KNOB[0], s.KNOB[1], 21.6), (0, 0, 1), node="bolt"),
                    selector=point((s.SELECTOR[0], s.SELECTOR[1] - 15, -19), (0, 0, -1), node="selector"), release=point((-156, -21.5, -17.3), (0, 0, -1), node="mag button"),
                    butt_folded=point(butt), butt=point(open_, (-1, 0, 0)), stock_strike=point((-22, -46, 0), (0, -1, 0), node="stock"), lanyard=point((-233, -133, 0), (0, -1, 0)), holster=point((-150, 0, 0), (1, 0, 0)), balance=point((-150, -14, 0))),
        holds=dict(one=dict(default=True, hands=1, right="trigger", ready="grip", left=None), two=dict(default=False, hands=2, right="trigger", ready="grip", left="mag")),
        grips=dict(right=hold("trigger", "right"), right_ready=hold("grip", "right"), right_pull=hold("pull", "right"), right_selector=hold("selector", "right"), left_magazine=hold("mag", "left"), left_release=hold("release", "left"), left_knobs=hold("knob", "left"), left_strike=hold("palm", "left"), left_fold=hold("fold", "left")))


FACTS = dict(
    name="Škorpion vz. 61", kind="machine pistol", calibre="7.65 × 17 mm", action="blowback, closed bolt",
    length=dict(folded=0.270, open=0.522), barrel=0.115, sight_line=0.148, width=0.043, height=0.167,
    mass=dict(empty=1.30, mag10=0.07, mag20=0.10, round=0.0077), velocity=317,
    rate=dict(game=850, factory=750, low=750, high=900), selector=["0", "1", "20"], sights=[75, 150], range=dict(one_hand=50, shoulder=150, most=1500),
    magazines=[dict(rounds=10, holster=True, length=0.074, loaded=0.147), dict(rounds=20, holster=False, length=0.127, loaded=0.254)],
    handling=dict(default="one", one=dict(hands=1, recoil=1.0, spread=1.0), two=dict(hands=2, recoil=0.62, spread=0.6), stock=dict(hands=2, recoil=0.36, spread=0.35), made_for="two"),
    bolt=dict(travel=0.074, stays_open=True), case=dict(way=[0, 1, 0], speed=[3.0, 4.2], spin=[35, 80]),
    cartridge=dict(length=0.025, case=0.0173, bullet=0.00785, rim=0.0091, neck=0.0085, bullet_mass=0.00475, energy=239),
    levels=[dict(level=0, use="hand"), dict(level=1, use="play"), dict(level=2, use="far")],
    magazine=dict(rear=ammo.REAR / 1000, head=ammo.HEAD / 1000, bend=ammo.BEND / 1000, radius=ammo.RADIUS / 1000, first=ammo.FIRST / 1000, pitch=ammo.PITCH / 1000, stagger=ammo.STAGGER / 1000, seat=ammo.SEAT / 1000),
    box=dict(rounds=50, size=m(*ammo.BOX), spots=[m(*q) for q in ammo.spots()]))

if __name__ == "__main__":
    out = dict(FACTS, rig=rig())
    body = ",\n".join(f' {json.dumps(k, ensure_ascii=False)}: ' + (json.dumps(v, ensure_ascii=False) if k != "rig" else "{\n" + ",\n".join(f'  {json.dumps(a)}: ' + (("{\n" + ",\n".join(f"   {json.dumps(b)}: {json.dumps(c)}" for b, c in w.items()) + "\n  }")) for a, w in v.items()) + "\n }") for k, v in out.items())
    with open(os.path.join(DATA, "skorpion.json"), "w") as f:
        f.write("{\n" + body + "\n}\n")
    json.load(open(os.path.join(DATA, "skorpion.json")))
    print("rig points:", ", ".join(out["rig"]["points"]))
