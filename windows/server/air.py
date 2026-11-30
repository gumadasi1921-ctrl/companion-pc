"""Qualidade do ar (Open-Meteo air-quality-api, sem chave) e fase da lua (cálculo local).

Só dado real: campo que a API não mandou fica de fora e o app mostra "sem dado". O AQI é o europeu
(european_aqi, 0-500; faixas oficiais da EEA: 0-20 boa, 20-40 razoável, 40-60 moderada, 60-80 ruim,
80-100 muito ruim, >100 extremamente ruim).
"""
import datetime as _dt
import math
import urllib.parse

AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
FIELDS = ("european_aqi", "pm2_5", "pm10", "ozone", "nitrogen_dioxide")
BANDS = ((20, "Boa"), (40, "Razoável"), (60, "Moderada"), (80, "Ruim"), (100, "Muito ruim"))
SYNODIC = 29.530588853
_NEW_MOON = _dt.datetime(2000, 1, 6, 18, 14, tzinfo=_dt.timezone.utc)   # lua nova de referência (UTC)
MOON_NAMES = ("Lua nova", "Crescente", "Quarto crescente", "Gibosa crescente",
              "Lua cheia", "Gibosa minguante", "Quarto minguante", "Minguante")


def band(aqi):
    """Nome da faixa do AQI europeu; None se não for número."""
    if isinstance(aqi, bool) or not isinstance(aqi, (int, float)) or aqi != aqi or aqi < 0:
        return None
    for top, name in BANDS:
        if aqi <= top:
            return name
    return "Extremo"


def _num(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
        return None
    return round(float(v), 1)


def parse_air(raw):
    """Resposta do Open-Meteo -> {aqi, band, pm25, pm10, o3, no2, time}. ValueError se não houver 'current'."""
    c = raw.get("current") if isinstance(raw, dict) else None
    if not isinstance(c, dict):
        raise ValueError("resposta de qualidade do ar inválida")
    out = {}
    for src, dst in (("european_aqi", "aqi"), ("pm2_5", "pm25"), ("pm10", "pm10"),
                     ("ozone", "o3"), ("nitrogen_dioxide", "no2")):
        v = _num(c.get(src))
        if v is not None:
            out[dst] = v
    if not out:
        raise ValueError("sem nenhum poluente")
    b = band(out.get("aqi"))
    if b:
        out["band"] = b
    if isinstance(c.get("time"), str):
        out["time"] = c["time"]
    return out


def fetch_air(place, http_json):
    qs = {"latitude": place["lat"], "longitude": place["lon"], "current": ",".join(FIELDS), "timezone": "auto"}
    return http_json(f"{AIR_URL}?{urllib.parse.urlencode(qs)}")


def moon(when=None):
    """Fase da lua para um instante (datetime com fuso, padrão agora): {age, phase 0..1, illum %, name}.
    Aproximação por período sinódico médio (erro de algumas horas): serve para fase/iluminação do dia."""
    when = when or _dt.datetime.now(_dt.timezone.utc)
    if when.tzinfo is None:
        when = when.replace(tzinfo=_dt.timezone.utc)
    days = (when - _NEW_MOON).total_seconds() / 86400.0
    age = days % SYNODIC
    phase = age / SYNODIC
    illum = (1 - math.cos(2 * math.pi * phase)) / 2
    name = MOON_NAMES[int(phase * 8 + 0.5) % 8]
    return {"age": round(age, 1), "phase": round(phase, 3), "illum": int(round(illum * 100)), "name": name}
