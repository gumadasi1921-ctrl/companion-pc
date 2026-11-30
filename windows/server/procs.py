"""Encerrar processo pelo celular (DESLIGADO por padrão: config.json "allow_proc_kill", só o painel liga).

Regras de segurança (nada é adivinhado; na dúvida, recusa):
- só processos do MESMO usuário do Companion (nunca SYSTEM / LOCAL SERVICE / NETWORK SERVICE);
- nunca processo de dentro da pasta do Windows nem a lista fechada de processos do sistema;
- nunca o próprio servidor, o supervisor, a bandeja nem os pais/filhos deles;
- o nome enviado pelo celular precisa ser igual ao do processo naquele pid (pid reaproveitado = recusa);
- "todas" = todos os processos do usuário com o MESMO nome e que passam nas regras acima.
Primeiro terminate(); o que não sair em 2 s recebe kill().
"""
import logging
import os

import psutil

log = logging.getLogger("companion.procs")

PROTECTED = frozenset(n.lower() for n in (
    "system", "system idle process", "registry", "memory compression", "secure system", "smss.exe", "csrss.exe", "wininit.exe",
    "winlogon.exe", "services.exe", "lsass.exe", "lsm.exe", "svchost.exe", "dwm.exe", "explorer.exe", "fontdrvhost.exe",
    "sihost.exe", "taskhostw.exe", "ctfmon.exe", "runtimebroker.exe", "searchhost.exe", "startmenuexperiencehost.exe",
    "shellexperiencehost.exe", "textinputhost.exe", "audiodg.exe", "spoolsv.exe", "msmpeng.exe", "securityhealthservice.exe",
    "conhost.exe", "wudfhost.exe", "dllhost.exe", "applicationframehost.exe", "lockapp.exe", "logonui.exe", "taskmgr.exe"))
SYSTEM_USERS = ("nt authority\\", "nt-autorität\\", "window manager\\", "font driver host\\")


class Refused(ValueError):
    """Recusa com motivo curto (vai ao celular; nunca nome de processo nem caminho)."""


def _windir():
    return os.path.normcase(os.environ.get("SystemRoot") or os.environ.get("WINDIR") or "C:\\Windows")


def _me_and_family():
    """pid do servidor + pais (supervisor, bandeja, shell que o abriu) + filhos dele."""
    out = {os.getpid()}
    try:
        me = psutil.Process()
        out.update(p.pid for p in me.parents())
        out.update(p.pid for p in me.children(recursive=True))
    except psutil.Error:
        pass
    return out


def check(p, family=None):
    """None se pode encerrar; senão o motivo da recusa. `p` = psutil.Process."""
    try:
        if p.pid <= 4:
            return "processo do sistema"
        if p.pid in (family if family is not None else _me_and_family()):
            return "o próprio Companion"
        name = p.name().lower()
        if name in PROTECTED:
            return "processo do sistema"
        user = (p.username() or "").lower()
        if any(user.startswith(s) for s in SYSTEM_USERS):
            return "processo do sistema"
        me = psutil.Process().username().lower()
        if user != me:
            return "de outro usuário"
        try:
            exe = os.path.normcase(p.exe() or "")
        except psutil.Error:
            exe = ""
        if not exe:
            return "sem permissão para ler o processo"
        if exe.startswith(_windir() + os.sep):
            return "processo do sistema"
    except psutil.NoSuchProcess:
        return "já encerrado"
    except psutil.Error:
        return "sem permissão"
    return None


def _end(procs):
    """terminate(); quem não sair em 2 s recebe kill(). Devolve quantos saíram."""
    for p in procs:
        try:
            p.terminate()
        except psutil.Error:
            pass
    gone, alive = psutil.wait_procs(procs, timeout=2)
    for p in alive:
        try:
            p.kill()
        except psutil.Error:
            pass
    gone2, _ = psutil.wait_procs(alive, timeout=2)
    return len(gone) + len(gone2)


def kill(pid, name, everything=False):
    """Encerra um processo (ou todos com o mesmo nome). Devolve {"killed": n}. Levanta Refused."""
    if isinstance(pid, bool) or not isinstance(pid, int) or pid <= 0 or not isinstance(name, str) or not name or len(name) > 260:
        raise Refused("pedido inválido")
    try:
        target = psutil.Process(pid)
        if target.name().lower() != name.lower():
            raise Refused("o processo mudou; atualize a lista")
    except psutil.NoSuchProcess:
        raise Refused("já encerrado") from None
    family = _me_and_family()
    why = check(target, family)
    if why:
        raise Refused(why)
    victims = [target]
    if everything:
        victims = []
        for p in psutil.process_iter(["name"]):
            try:
                if (p.info["name"] or "").lower() == name.lower() and check(p, family) is None:
                    victims.append(p)
            except psutil.Error:
                continue
        if not victims:
            raise Refused("nada para encerrar")
    n = _end(victims)
    log.info("processo encerrado pelo celular (%d)", n)   # nunca o nome
    return {"killed": n}
