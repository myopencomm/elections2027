#!/usr/bin/env python3
"""Met à jour les votes de l'Assemblée dans index.html.

Usage : python3 -I tools/votes.py [chemin/Scrutins.json.zip]
Sans argument, télécharge les données ouvertes de la 17e législature
(data.assemblee-nationale.fr). Les votes retenus sont dans tools/votes.json ;
le bloc entre /*VOTES*/ et /*/VOTES*/ de index.html est réécrit.
L'intitulé officiel de chaque scrutin vient des données ouvertes ; les liens
vers le texte (dos, am, jo) sont dans votes.json.
"""
import io, json, os, re, sys, urllib.request, zipfile

URL = "https://data.assemblee-nationale.fr/static/openData/repository/17/loi/scrutins/Scrutins.json.zip"
GN = {"PO845413": "LFI", "PO845514": "GDR", "PO845439": "Eco", "PO845419": "SOC", "PO845485": "LIOT",
      "PO845454": "Dem", "PO845407": "EPR", "PO845470": "HOR", "PO845425": "DR",
      "PO847173": "UDR", "PO872880": "UDR", "PO845401": "RN"}
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

cfg = json.load(open(os.path.join(HERE, "votes.json"), encoding="utf-8"))
data = open(sys.argv[1], "rb").read() if len(sys.argv) > 1 else urllib.request.urlopen(URL).read()
z = zipfile.ZipFile(io.BytesIO(data))
names = {n.rsplit("V", 1)[-1].split(".")[0]: n for n in z.namelist() if n.endswith(".json")}

out = []
for v in cfg["votes"]:
    s = json.load(z.open(names[str(v["n"])]))["scrutin"]
    gs = s["ventilationVotes"]["organe"]["groupes"]["groupe"]
    gs = gs if isinstance(gs, list) else [gs]
    G = {}
    for g in gs:
        if g["organeRef"] in GN:
            d = g["vote"]["decompteVoix"]
            G[GN[g["organeRef"]]] = [int(d["pour"]), int(d["contre"]), int(d["abstentions"])]
    tot = s["syntheseVote"]["decompte"]
    o = {"k": v["k"], "n": v["n"], "d": v["d"], "dt": s["dateScrutin"],
         "ok": 1 if s["sort"]["code"] == "adopté" else 0, "t": v["t"], "no": v["no"],
         "obj": (s.get("objet") or {}).get("libelle") or s["titre"],
         "tot": [int(tot["pour"]), int(tot["contre"]), int(tot["abstentions"])], "G": G}
    # Liens officiels (voir README) : dossier législatif AN, amendement voté, loi au Journal officiel
    for f in ("dos", "am", "jo"):
        if v.get(f):
            o[f] = v[f]
    if not v.get("dos"):
        print(f"Attention : scrutin {v['n']} sans dossier législatif (champ dos)", file=sys.stderr)
    out.append(o)

js = "const VMAJ=" + json.dumps(cfg["maj"], ensure_ascii=False) + ";\nconst VOTES=[\n" + \
     ",\n".join(json.dumps(o, ensure_ascii=False, separators=(",", ":")) for o in out) + "\n];"
p = os.path.join(ROOT, "index.html")
html = open(p, encoding="utf-8").read()
new, k = re.subn(r"/\*VOTES\*/.*?/\*/VOTES\*/", lambda m: "/*VOTES*/\n" + js + "\n/*/VOTES*/", html, flags=re.S)
if k != 1:
    sys.exit("Marqueurs /*VOTES*/ … /*/VOTES*/ introuvables dans index.html")
open(p, "w", encoding="utf-8").write(new)
print(f"{len(out)} votes écrits dans index.html")
