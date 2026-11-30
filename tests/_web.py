"""Monta o texto do app web como se ainda fosse um arquivo só (troca <link css/…> e <script src="js/…"> pelo conteúdo)."""
import re
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "windows" / "server" / "web"


def html():
    def rd(p):
        return (WEB / p).read_text(encoding="utf-8")
    t = rd("index.html")
    t = re.sub(r'<link rel="stylesheet" href="(css/[\w-]+\.css)">', lambda m: "<style>\n" + rd(m.group(1)) + "</style>", t)
    return re.sub(r'<script src="(js/[\w-]+\.js)"></script>', lambda m: "<script>\n" + rd(m.group(1)) + "</script>", t)
