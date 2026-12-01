"""Offline model adapters for the fictional investigation benchmark."""

import hashlib
import json
import os
import select
import socket
from subprocess import DEVNULL, PIPE, Popen, TimeoutExpired, run
from threading import Event, Thread
from time import monotonic, sleep
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener


def check_file(path, digest):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != digest:
            raise ValueError(f"Checksum mismatch for {path.name}")


class JsonWorker:
    def __init__(self, args, *, startup=None, stderr=DEVNULL):
        self.proc = Popen(args, stdin=PIPE, stdout=PIPE, stderr=stderr)
        self.output = bytearray()
        if startup is not None:
            try:
                if self.receive(startup).get("ready") is not True:
                    raise ValueError("Local worker did not start")
            except BaseException:
                self.close()
                raise

    def receive(self, seconds):
        deadline = monotonic() + seconds
        fd = self.proc.stdout.fileno()
        while b"\n" not in self.output:
            left = deadline - monotonic()
            if left <= 0 or not select.select([fd], [], [], left)[0]:
                raise TimeoutError("Local model deadline")
            data = os.read(fd, 4096)
            if not data or len(self.output) + len(data) > 16384:
                raise ValueError("Local worker reply is missing or too large")
            self.output.extend(data)
        line, self.output = self.output.split(b"\n", 1)
        result = json.loads(line)
        if not isinstance(result, dict):
            raise ValueError("Malformed worker response")
        return result

    def exchange(self, item, seconds):
        try:
            self.proc.stdin.write(json.dumps(item).encode() + b"\n")
            self.proc.stdin.flush()
            return self.receive(seconds)
        except (TimeoutError, ValueError, OSError):
            self.close()  # Never let a late worker response answer the next step.
            raise

    def close(self):
        if self.proc.poll() is None:
            self.proc.kill()
        self.proc.wait()
        self.proc.stdin.close()
        self.proc.stdout.close()


def action_prompt(menu):
    from .investigation_policy import LABELS

    options = "\n".join(f"{action}: {LABELS[action]}" for action in menu.actions)
    facts = "\n".join(menu.facts)
    return ("Choose the next useful check. Prefer resolving an open evidence question before stopping. "
              "Ask for a document only when it is needed. Use only the given action IDs.\n"
              f"{facts}\nAvailable actions:\n{options}")

class Gemma:
    def __init__(self, binary, weights, sha256, *, adapter=None, request_timeout=8, backend="cpu", stderr=DEVNULL):
        cold_start = monotonic()
        check_file(weights, sha256)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        self.origin = f"http://127.0.0.1:{port}"
        self.opener = build_opener(ProxyHandler({}))
        start = monotonic()
        device = ["--device", "MTL0", "-ngl", "999"] if backend == "metal" else ["-ngl", "0"]
        lora = ["--lora", adapter] if adapter is not None else []
        self.proc = Popen([binary, "-m", weights, *lora, "--host", "127.0.0.1", "--port", str(port),
                           "-c", "1024", "-np", "1", "-t", "4", *device,
                           "--reasoning", "off", "--no-webui"], stdout=DEVNULL, stderr=stderr)
        self.rss = None
        self.calls = 0
        self.request_timeout = request_timeout
        self.stop_sampling = Event()
        self.sampler = Thread(target=self._sample_rss, daemon=True)
        self.sampler.start()
        try:
            while monotonic() - start < 90 and self.proc.poll() is None:
                try:
                    with self.opener.open(self.origin + "/health", timeout=1):
                        break
                except (OSError, URLError):
                    sleep(0.25)
            else:
                raise RuntimeError("Local Gemma failed to start")
        except BaseException:
            self.close()
            raise
        self.startup_ms = round((monotonic() - cold_start) * 1000, 1)

    def _sample_rss(self):
        while not self.stop_sampling.is_set():
            try:
                sample = run(["ps", "-o", "rss=", "-p", str(self.proc.pid)],
                             capture_output=True, timeout=1).stdout.strip()
            except (OSError, TimeoutExpired):
                return
            if sample.isdigit():
                self.rss = max(self.rss or 0.0, round(int(sample) / 1024, 1))
            self.stop_sampling.wait(0.1)

    def select_action(self, prompt, actions):

        schema = {"type": "object", "properties": {"action": {"type": "string", "enum": actions}},
                  "required": ["action"], "additionalProperties": False}
        payload = {"messages": [{"role": "user", "content": prompt}], "max_tokens": 32,
                   "temperature": 0, "chat_template_kwargs": {"enable_thinking": False},
                   "response_format": {"type": "json_schema", "schema": schema}}
        request = Request(self.origin + "/v1/chat/completions", json.dumps(payload).encode(),
                          {"Content-Type": "application/json"}, method="POST")
        if self.proc.poll() is not None:
            raise RuntimeError("The local Gemma runtime is unavailable")
        self.calls += 1
        try:
            with self.opener.open(request, timeout=self.request_timeout) as response:
                reply = json.loads(response.read(16385))
        except (TimeoutError, ValueError, OSError):
            self.close()
            raise
        try:
            result = json.loads(reply["choices"][0]["message"]["content"])
        except (KeyError, IndexError, TypeError, ValueError):
            return None
        if not isinstance(result, dict) or set(result) != {"action"} or not isinstance(result["action"], str):
            return "invalid"
        return result["action"]

    def __call__(self, menu):
        from .investigation_policy import Decision

        action = self.select_action(action_prompt(menu), menu.actions)
        return Decision(menu.revision, action) if action is not None else None

    def close(self):
        self.stop_sampling.set()
        if self.proc.poll() is None:
            self.proc.kill()
        self.proc.wait()
        self.sampler.join()
