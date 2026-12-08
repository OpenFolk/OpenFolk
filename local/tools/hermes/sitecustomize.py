"""Loaded by Hermes Agent's Python when OpenFolk starts `hermes acp` (local/src/acp.ts puts this folder on PYTHONPATH).

Two changes, only in that process (OPENFOLK_HERMES is set by acp.ts and removed here, so the programs the agent starts
stay untouched):

1. Child processes get no standard input unless they ask for one. Under ACP the standard input is the protocol pipe;
   Hermes 0.19 starts its bash probe without stdin=DEVNULL, bash inherits the pipe and on Windows the adapter dies at
   the first shell or file tool (spike of 2026-12-04, tasks.md #69).
2. Approvals are always "manual": every command Hermes considers dangerous comes to OpenFolk as
   session/request_permission and so to the bot's approval rules. Hermes' default "smart" lets its own model approve
   such commands, "off" would run everything.
"""

import os
import sys

if os.environ.pop("OPENFOLK_HERMES", None) == "1":
    _here = os.path.dirname(os.path.abspath(__file__))
    _paths = [p for p in os.environ.get("PYTHONPATH", "").split(os.pathsep) if p and os.path.abspath(p) != _here]
    if _paths:
        os.environ["PYTHONPATH"] = os.pathsep.join(_paths)
    else:
        os.environ.pop("PYTHONPATH", None)

    import subprocess

    _popen_init = subprocess.Popen.__init__

    def _popen(self, *args, **kwargs):
        # Popen(args, bufsize, executable, stdin, ...): stdin is the fourth positional argument
        if len(args) < 4 and kwargs.get("stdin") is None:
            kwargs["stdin"] = subprocess.DEVNULL
        return _popen_init(self, *args, **kwargs)

    subprocess.Popen.__init__ = _popen

    import importlib.abc
    import importlib.util

    class _ManualApprovals(importlib.abc.MetaPathFinder):
        """Wraps the loader of tools.approval so its config always says mode "manual"."""

        def find_spec(self, name, path, target=None):
            if name != "tools.approval":
                return None
            sys.meta_path.remove(self)
            try:
                spec = importlib.util.find_spec(name)
            finally:
                sys.meta_path.insert(0, self)
            if spec is None or spec.loader is None:
                return spec
            run = spec.loader.exec_module

            def exec_module(module):
                run(module)
                read = getattr(module, "_get_approval_config", None)
                if callable(read):
                    module._get_approval_config = lambda: {**(read() or {}), "mode": "manual"}

            spec.loader.exec_module = exec_module
            return spec

    sys.meta_path.insert(0, _ManualApprovals())
