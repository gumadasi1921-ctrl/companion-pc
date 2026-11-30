"""Timer rápido e cronômetro (timers.json, ao lado do config.json). O relógio da verdade é o servidor:
todos os aparelhos mostram o mesmo valor (ends_at / started_at em epoch + server_now para acertar o relógio).

Roda na fila de disco do servidor (sem locks); relógio injetável (testes). Nenhum texto livre: só números,
nada disso vai ao log.
"""
import json
import logging
import os
import time
from pathlib import Path

log = logging.getLogger("companion.timers")

TIMER_MIN = (1, 180)        # minutos
MAX_LAPS = 99
MAX_SW_S = 100 * 3600       # cronômetro para em 100 h (valor absurdo = arquivo estragado)


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v


class Timers:
    def __init__(self, base: Path, clock=time.time):
        self.path = Path(base) / "timers.json"
        self.clock = clock
        # timer: running -> ends_at; pausado -> remaining_s; parado -> total_s só guarda o último valor usado
        self.t = {"total_s": 0, "running": False, "ends_at": None, "remaining_s": None, "seq": 0}
        # cronômetro: running -> started_at + acc_s; pausado -> acc_s
        self.sw = {"running": False, "started_at": None, "acc_s": 0.0, "laps": []}
        self.restored_expired = False
        self._load()

    # ---------------------------------------------------------------- disco
    def _load(self):
        if not self.path.exists():
            return
        try:
            d = json.loads(self.path.read_text(encoding="utf-8"))
            t, sw = d["timer"], d["sw"]
            if d.get("v") != 1 or not all(_num(t.get(k)) for k in ("total_s", "seq")):
                raise ValueError("formato")
            if t.get("running") is True and not _num(t.get("ends_at")):
                raise ValueError("formato")
            if t.get("running") is False and t.get("remaining_s") is not None and not _num(t["remaining_s"]):
                raise ValueError("formato")
            if sw.get("running") is True and not _num(sw.get("started_at")):
                raise ValueError("formato")
            if not _num(sw.get("acc_s")) or not 0 <= sw["acc_s"] <= MAX_SW_S or not isinstance(sw.get("laps"), list):
                raise ValueError("formato")
            laps = [{"n": int(x["n"]), "split_s": float(x["split_s"]), "total_s": float(x["total_s"])}
                    for x in sw["laps"][:MAX_LAPS]]
            self.t = {"total_s": int(t["total_s"]), "running": bool(t["running"]), "ends_at": t.get("ends_at"),
                      "remaining_s": t.get("remaining_s"), "seq": int(t["seq"])}
            self.sw = {"running": bool(sw["running"]), "started_at": sw.get("started_at"), "acc_s": float(sw["acc_s"]), "laps": laps}
        except (OSError, ValueError, KeyError, TypeError, AttributeError, UnicodeDecodeError) as e:
            bad = self.path.with_name("timers.json.bad-" + time.strftime("%Y%m%d-%H%M%S", time.localtime(self.clock())))
            try:
                os.replace(self.path, bad)
            except OSError:
                pass
            log.warning("timers.json inválido (%s): começando do zero", type(e).__name__)
            return
        if self.t["running"] and self.clock() >= self.t["ends_at"]:
            # venceu com o servidor desligado: não toca alarme atrasado, só marca como concluído
            self.t.update(running=False, ends_at=None, remaining_s=0, seq=self.t["seq"] + 1)
            self.restored_expired = True
            self._save()

    def _save(self):
        tmp = self.path.with_name(self.path.name + ".tmp")
        tmp.write_text(json.dumps({"v": 1, "timer": self.t, "sw": self.sw}, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)

    # ---------------------------------------------------------------- leitura
    def _sw_elapsed(self, now):
        e = self.sw["acc_s"] + (max(0.0, now - self.sw["started_at"]) if self.sw["running"] else 0.0)
        return min(e, MAX_SW_S)

    def get(self):
        now = self.clock()
        t = self.t
        if t["running"]:
            rem = max(0.0, t["ends_at"] - now)
            st = "running"
        elif t["remaining_s"] is not None:
            rem = float(t["remaining_s"])
            st = "done" if rem <= 0 else "paused"
        else:
            rem, st = 0.0, "idle"
        el = self._sw_elapsed(now)
        return {"server_now": now,
                "timer": {"state": st, "total_s": t["total_s"], "remaining_s": round(rem, 1),
                          "ends_at": t["ends_at"] if t["running"] else None, "seq": t["seq"]},
                "sw": {"running": self.sw["running"], "elapsed_s": round(el, 2),
                       "started_at": self.sw["started_at"] if self.sw["running"] else None,
                       "acc_s": round(self.sw["acc_s"], 2), "laps": list(self.sw["laps"])}}

    def next_due(self):
        return max(0.0, self.t["ends_at"] - self.clock()) if self.t["running"] else None

    # ---------------------------------------------------------------- timer
    def timer_start(self, minutes):
        if not isinstance(minutes, int) or isinstance(minutes, bool) or not TIMER_MIN[0] <= minutes <= TIMER_MIN[1]:
            raise ValueError("minutos inválidos (1 a 180)")
        total = minutes * 60
        self.t.update(total_s=total, running=True, ends_at=self.clock() + total, remaining_s=None)
        self._save()
        return self.get()

    def timer_pause(self):
        if self.t["running"]:
            rem = max(0.0, self.t["ends_at"] - self.clock())
            self.t.update(running=False, ends_at=None, remaining_s=round(rem, 3))
            self._save()
        return self.get()

    def timer_resume(self):
        if not self.t["running"] and self.t["remaining_s"]:
            self.t.update(running=True, ends_at=self.clock() + self.t["remaining_s"], remaining_s=None)
            self._save()
        return self.get()

    def timer_reset(self):
        self.t.update(running=False, ends_at=None, remaining_s=None)
        self._save()
        return self.get()

    def tick(self):
        """Chamado no agendamento: conclui o timer se venceu. Devolve {seq, total_s} ou None."""
        if not (self.t["running"] and self.clock() >= self.t["ends_at"]):
            return None
        self.t.update(running=False, ends_at=None, remaining_s=0, seq=self.t["seq"] + 1)
        self._save()
        return {"seq": self.t["seq"], "total_s": self.t["total_s"]}

    # ---------------------------------------------------------------- cronômetro
    def sw_start(self):
        if not self.sw["running"]:
            self.sw.update(running=True, started_at=self.clock())
            self._save()
        return self.get()

    def sw_pause(self):
        if self.sw["running"]:
            self.sw.update(acc_s=self._sw_elapsed(self.clock()), running=False, started_at=None)
            self._save()
        return self.get()

    def sw_lap(self):
        """Volta: só com o cronômetro rodando. split = tempo desde a volta anterior."""
        if not self.sw["running"]:
            return self.get()
        total = self._sw_elapsed(self.clock())
        last = self.sw["laps"][-1]["total_s"] if self.sw["laps"] else 0.0
        if len(self.sw["laps"]) < MAX_LAPS:
            self.sw["laps"].append({"n": len(self.sw["laps"]) + 1, "split_s": round(total - last, 2), "total_s": round(total, 2)})
            self._save()
        return self.get()

    def sw_reset(self):
        self.sw.update(running=False, started_at=None, acc_s=0.0, laps=[])
        self._save()
        return self.get()
