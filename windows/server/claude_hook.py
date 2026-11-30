"""Instala/remove o hook do Companion em ~/.claude/settings.json (Claude Code).

Só mexe nas entradas do Companion (comando com 127.0.0.1:<porta>/hook/claude/); hooks de outros (graphify etc.)
ficam como estão. Antes da primeira alteração guarda settings.json.companion.bak (a cópia de antes de tudo).
Escrita atômica. JSON inválido ou formato estranho = recusa, nada é gravado.
Windows: SÓ curl.exe com --max-time e "|| exit 0" (nada do comando "timeout"); em curtos, 3 s.
Ideia do PhoneBox (MIT, © 2026 Ersin KOÇ), reescrita em Python.
"""
import json
import os
import shutil
from pathlib import Path

import claude_perm

MARK = "/hook/claude/"
CURTOS = ("PostToolUse", "Stop", "UserPromptSubmit")
BAK = "settings.json.companion.bak"


def default_path():
    base = os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(base) / "settings.json" if base else Path.home() / ".claude" / "settings.json"


def command(port, path, max_time):
    exe = "curl.exe" if os.name == "nt" else "curl"
    return (f'{exe} -s --noproxy 127.0.0.1 --max-time {int(max_time)} -X POST http://127.0.0.1:{int(port)}{path} '
            f'-H "Content-Type: application/json" --data-binary "@-" || exit 0')


def wanted(port, timeout_s):
    """evento -> (matcher|None, entrada do hook)."""
    return {
        "PermissionRequest": ("*", {"type": "command", "command": command(port, claude_perm.PATH_PERM, timeout_s + 5),
                                    "timeout": timeout_s + 15}),   # maior que a espera do servidor: o Claude Code não corta antes
        **{ev: ("*" if ev == "PostToolUse" else None,
                {"type": "command", "command": command(port, claude_perm.PATH_DONE, 3), "timeout": 10})
           for ev in CURTOS},
    }


def _ours(h):
    return isinstance(h, dict) and MARK in str(h.get("command", "")) and "127.0.0.1" in str(h.get("command", ""))


def _load(path):
    path = Path(path)
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        raise ValueError("settings.json inválido: não mexi nele") from None
    if not isinstance(data, dict):
        raise ValueError("settings.json inválido: não mexi nele")
    return data


def _hooks(data):
    hooks = data.setdefault("hooks", {})
    if not isinstance(hooks, dict):
        raise ValueError("hooks do settings.json em formato desconhecido: não mexi nele")
    return hooks


def _strip(hooks, ev):
    """Tira só as entradas do Companion do evento; grupos que ficam vazios saem. Formato estranho = recusa."""
    groups = hooks.get(ev)
    if groups is None:
        return
    if not isinstance(groups, list) or not all(isinstance(g, dict) and isinstance(g.get("hooks", []), list) for g in groups):
        raise ValueError(f"hook {ev} em formato desconhecido: não mexi nele")
    for g in list(groups):
        g["hooks"] = [h for h in g.get("hooks", []) if not _ours(h)]
        if not g["hooks"]:
            groups.remove(g)
    if not groups:
        del hooks[ev]


def _write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    bak = path.with_name(BAK)
    if path.exists() and not bak.exists():
        shutil.copy2(path, bak)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)


def install(path, port, timeout_s):
    data = _load(path)
    hooks = _hooks(data)
    for ev in ("PermissionRequest", *CURTOS):
        _strip(hooks, ev)
    for ev, (matcher, entry) in wanted(port, timeout_s).items():
        group = {"hooks": [entry]}
        if matcher:
            group = {"matcher": matcher, **group}
        hooks.setdefault(ev, []).append(group)
    _write(path, data)
    return status(path, port, timeout_s)


def remove(path):
    if not Path(path).exists():
        return {"installed": False, "partial": False, "exists": False}
    data = _load(path)
    hooks = data.get("hooks")
    if isinstance(hooks, dict):
        for ev in ("PermissionRequest", *CURTOS):
            _strip(hooks, ev)
        if not hooks:
            del data["hooks"]
    _write(path, data)
    return status(path, 0, 0)


def status(path, port, timeout_s):
    """{exists, installed (os 4 eventos), partial, current (porta e prazo iguais aos de agora), backup}"""
    p = Path(path)
    try:
        data = _load(p)
    except ValueError as e:
        return {"exists": True, "installed": False, "partial": False, "current": False, "backup": False, "error": str(e)}
    hooks = data.get("hooks") if isinstance(data.get("hooks"), dict) else {}
    found = {}
    for ev in ("PermissionRequest", *CURTOS):
        for g in hooks.get(ev) or []:
            for h in (g.get("hooks") if isinstance(g, dict) and isinstance(g.get("hooks"), list) else []):
                if _ours(h):
                    found[ev] = h
    want = wanted(port, timeout_s) if port else {}
    current = bool(want) and all(found.get(ev, {}).get("command") == e["command"] and found[ev].get("timeout") == e["timeout"]
                                 for ev, (_, e) in want.items() if ev in found) and len(found) == len(want)
    return {"exists": p.exists(), "installed": len(found) == 4, "partial": 0 < len(found) < 4,
            "current": current, "backup": p.with_name(BAK).exists()}
