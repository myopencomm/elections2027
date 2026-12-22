#!/usr/bin/env python3
"""Met à jour les votes de l'Assemblée dans index.html.

Usage :
  python3 -I tools/votes.py [Scrutins.json.zip]
      Réécrit le bloc entre /*VOTES*/ et /*/VOTES*/ de index.html à partir de
      tools/votes.json (votes retenus, sens, liens officiels) et des données
      ouvertes de la 17e législature (téléchargées si aucun fichier n'est donné).
  python3 -I tools/votes.py --auto [--rapport FICHIER] [Scrutins.json.zip]
      Relevé automatique (GitHub Actions, chaque lundi) : met aussi la date du
      relevé à aujourd'hui, et liste dans FICHIER (Markdown) les nouveaux
      scrutins qui touchent un sujet du quiz, pour relecture. Ils ne sont
      jamais ajoutés au site sans relecture : le sens d'un vote est un choix.

L'intitulé officiel de chaque scrutin vient des données ouvertes ; les liens
vers le texte (dos, am, jo) sont dans votes.json.
"""
import argparse, io, json, os, re, sys, time, urllib.request, zipfile

URL = "https://data.assemblee-nationale.fr/static/openData/repository/17/loi/scrutins/Scrutins.json.zip"
SCR = "https://www.assemblee-nationale.fr/dyn/17/scrutins/"
GN = {"PO845413": "LFI", "PO845514": "GDR", "PO845439": "Eco", "PO845419": "SOC", "PO845485": "LIOT",
      "PO845454": "Dem", "PO845407": "EPR", "PO845470": "HOR", "PO845425": "DR",
      "PO847173": "UDR", "PO872880": "UDR", "PO845401": "RN"}
NI = {"PO840056"}  # non-inscrits : pas un groupe
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CFG = os.path.join(HERE, "votes.json")
# Veille et jour de chaque tour de la présidentielle (outre-mer compris) : aucune mise à jour du site
# Les deux calendriers possibles : 18 avril / 2 mai, ou 11 / 25 avril (décision attendue au 22/12/2026).
RESERVE = {"2027-04-09", "2027-04-10", "2027-04-11", "2027-04-23", "2027-04-24", "2027-04-25", "2027-04-16", "2027-04-17", "2027-04-18", "2027-04-30", "2027-05-01", "2027-05-02"}
MOIS = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split()

# Mots qui rattachent un scrutin à un sujet du quiz (numéro de question de Q dans index.html)
SUJETS = [
    (0, "Retraites", r"retraite|âge légal|âge de départ"),
    (1, "Impôts (ISF)", r"fortune|patrimoine|ultra.riches|zucman|impôt plancher"),
    (2, "Immigration", r"immigration|étrangers?\b|titre de séjour|asile|aide médicale de l.état|regroupement familial|expulsion|rétention|franco-algérien"),
    (3, "Énergie (nucléaire)", r"réacteur|centrales? nucléaire|énergie nucléaire|nucléaire civil|filière nucléaire"),
    (4, "Peines planchers", r"peines? plancher|peines? minimale|récidive|exécution des peines|justice pénale des mineurs"),
    (5, "Défense européenne", r"défense européenne|europe de la défense|industrie de défense européenne"),
    (6, "International (Ukraine)", r"ukraine|russie"),
    (7, "Travail (32 h)", r"32 heures|temps de travail|durée du travail|semaine de quatre jours|35 heures"),
    (8, "Institutions (RIC)", r"référendum"),
    (9, "Pesticides", r"pesticide|néonicotino|acétamipride|glyphosate|phytosanitaire|agriculteur"),
    (10, "Fonction publique", r"fonction publique|fonctionnaires|agents publics"),
    (11, "Héritage", r"succession|héritage|transmission"),
    (12, "Dépenses publiques", r"finances publiques|dépenses publiques|\bdette\b"),
    (13, "Éoliennes", r"éolien|moratoire|renouvelable|programmation nationale énergie|énergie et climat"),
    (14, "Santé", r"médecin|déserts? médica|accès aux soins|installation des"),
    (15, "Budget de la défense", r"programmation militaire|défense nationale|armées|budget de la défense"),
    (16, "Chômage", r"chômage|demandeurs d.emploi|rupture conventionnelle"),
    (17, "SMIC", r"smic|salaire minimum|salaires"),
    (18, "Nationalité", r"nationalité|droit du sol"),
    (19, "Constitution", r"révision constitutionnelle|loi constitutionnelle|vie république|nouvelle constitution"),
    (20, "Souveraineté", r"primauté|droit européen|souveraineté"),
    (21, "Électricité", r"électricité|marché européen de l.énergie|tarif réglementé"),
    (22, "Service national", r"service national|service militaire|service civique"),
    (23, "École", r"uniforme|tenue (unique|commune)"),
    (24, "Retraite à 60 ans", r"retraite à 60|60 ans"),
    (25, "Capitalisation", r"capitalisation|épargne retraite|fonds de pension"),
    (26, "Voitures thermiques", r"thermique|véhicules? neufs|faibles émissions|automobile"),
    (27, "Laïcité", r"islamis|frères musulmans|séparatisme|entrisme|principes de la république|lieux? de culte"),
    (28, "Proportionnelle", r"proportionnelle|mode de scrutin"),
    (29, "Fin de vie", r"aide à mourir|fin de vie|soins palliatifs"),
    (30, "Cannabis", r"cannabis|stupéfiants|usage de drogues"),
    (31, "Reconnaissance faciale", r"reconnaissance faciale|vidéoprotection|vidéosurveillance|caméras augmentées|biométri"),
    (32, "ZFE", r"zones? à faibles émissions|\bZFE\b|crit.air"),
    (33, "Loyers", r"encadrement des loyers|loyers?\b|logement locatif"),
]
BUDGET = re.compile(r"loi de finances|financement de la sécurité sociale", re.I)
FINAL = re.compile(r"^(l.ensemble|la proposition de résolution|l.article unique)", re.I)
TEXTE = re.compile(r"(?:de la|du|d'une?) ((?:proposition|projet) de (?:loi|résolution)[^(]*)", re.I)


def date_fr(t):
    return f"{'1er' if t.tm_mday == 1 else t.tm_mday} {MOIS[t.tm_mon - 1]} {t.tm_year}"


def save_cfg(cfg):
    body = ",\n".join("  " + json.dumps(v, ensure_ascii=False, separators=(",", ":")) for v in cfg["votes"])
    head = "".join(f' "{k}":{json.dumps(cfg[k], ensure_ascii=False)},\n' for k in cfg if k != "votes")
    open(CFG, "w", encoding="utf-8").write("{\n" + head + ' "votes":[\n' + body + "\n ]\n}\n")


def groupes(s):
    gs = s["ventilationVotes"]["organe"]["groupes"]["groupe"]
    return gs if isinstance(gs, list) else [gs]


def veille(scr, vu, deja):
    """Scrutins de numéro > vu qui touchent un sujet du quiz. Renvoie (markdown, nouveau vu)."""
    news = sorted((n, s) for n, s in scr.items() if n > vu and n not in deja)
    if not news:
        return "", vu
    finals, autres, budget, inconnus = {}, {}, [], set()
    for n, s in news:
        for g in groupes(s):
            if g["organeRef"] not in GN and g["organeRef"] not in NI:
                inconnus.add(g["organeRef"])
        t = s["titre"]
        if BUDGET.search(t):
            budget.append(n)
            continue
        ks = [(k, th) for k, th, rx in SUJETS if re.search(rx, t, re.I)]
        if not ks:
            continue
        if FINAL.search(t):
            for k in ks:
                finals.setdefault(k, []).append((n, s))
        else:
            m = TEXTE.search(t)
            nom = (m.group(1).strip() if m else t)[:160]
            autres.setdefault((ks[0], nom), []).append(n)
    sd = lambda s: time.strftime("%d/%m/%Y", time.strptime(s["dateScrutin"], "%Y-%m-%d"))
    out = [f"Scrutins n° {news[0][0]} à {news[-1][0]} ({sd(news[0][1])} au {sd(news[-1][1])}), "
           f"repérés par mots-clés. À relire avant tout ajout (sens du vote, portée réelle du texte).\n"]
    if finals:
        out.append("### Votes sur un texte entier ou une résolution")
        for (k, th), xs in sorted(finals.items()):
            out.append(f"**{th}** (question {k})")
            for n, s in xs:
                d = s["syntheseVote"]["decompte"]
                out.append(f"- [n° {n}]({SCR}{n}) · {sd(s)} · {s['sort']['code']} ({d['pour']} pour, {d['contre']} contre, "
                           f"{d['abstentions']} abst.) : {s['titre']}")
    if autres:
        out.append("\n### Articles et amendements (regroupés par texte)")
        for ((k, th), nom), ns in sorted(autres.items()):
            out.append(f"- **{th}** : {len(ns)} scrutin(s) sur « {nom} » (n° {', '.join(f'[{n}]({SCR}{n})' for n in ns[:8])}"
                       f"{' …' if len(ns) > 8 else ''})")
    if budget:
        out.append(f"\n### Budget\n- {len(budget)} scrutin(s) sur les lois de finances ou de financement de la Sécurité sociale "
                   f"(n° [{budget[0]}]({SCR}{budget[0]}) à [{budget[-1]}]({SCR}{budget[-1]})). Leur intitulé ne dit pas le contenu "
                   f"de l'amendement : à parcourir pour ISF, héritage, fonctionnaires, dépenses.")
    if inconnus:
        out.append(f"\n### Attention\n- Groupe(s) inconnu(s) dans les votes : {', '.join(sorted(inconnus))}. "
                   f"Les ajouter dans `GN` (tools/votes.py) et `GRP` (index.html).")
    rien = not (finals or autres or budget or inconnus)
    return ("" if rien else "\n".join(out) + "\n"), news[-1][0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("zip", nargs="?")
    ap.add_argument("--auto", action="store_true")
    ap.add_argument("--rapport")
    a = ap.parse_args()
    if a.auto and time.strftime("%Y-%m-%d") in RESERVE:
        print("Veille ou jour de scrutin : pas de mise à jour du site aujourd'hui.")
        return
    cfg = json.load(open(CFG, encoding="utf-8"))
    data = open(a.zip, "rb").read() if a.zip else urllib.request.urlopen(URL, timeout=300).read()
    z = zipfile.ZipFile(io.BytesIO(data))
    names = {int(n.rsplit("V", 1)[-1].split(".")[0]): n for n in z.namelist() if n.endswith(".json")}

    out = []
    for v in cfg["votes"]:
        s = json.load(z.open(names[v["n"]]))["scrutin"]
        G = {}
        for g in groupes(s):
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

    if a.auto:
        cfg["maj"] = date_fr(time.localtime())
        scr = {n: json.load(z.open(p))["scrutin"] for n, p in names.items() if n > cfg.get("vu", 0)}
        rapport, cfg["vu"] = veille(scr, cfg.get("vu", 0), {v["n"] for v in cfg["votes"]})
        if a.rapport and rapport:
            open(a.rapport, "w", encoding="utf-8").write(rapport)
        print(f"Relevé du {cfg['maj']} ; scrutins examinés jusqu'au n° {cfg['vu']} ; "
              f"{'nouveaux votes à relire' if rapport else 'rien à relire'}")
        save_cfg(cfg)

    js = "const VMAJ=" + json.dumps(cfg["maj"], ensure_ascii=False) + ";\nconst VOTES=[\n" + \
         ",\n".join(json.dumps(o, ensure_ascii=False, separators=(",", ":")) for o in out) + "\n];"
    p = os.path.join(ROOT, "index.html")
    html = open(p, encoding="utf-8").read()
    new, k = re.subn(r"/\*VOTES\*/.*?/\*/VOTES\*/", lambda m: "/*VOTES*/\n" + js + "\n/*/VOTES*/", html, flags=re.S)
    if k != 1:
        sys.exit("Marqueurs /*VOTES*/ … /*/VOTES*/ introuvables dans index.html")
    open(p, "w", encoding="utf-8").write(new)
    print(f"{len(out)} votes écrits dans index.html")


if __name__ == "__main__":
    main()
